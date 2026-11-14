import { expect, test, type APIRequestContext } from "@playwright/test";
import postgres from "postgres";
import { createHash, randomBytes } from "node:crypto";
import { expectNoHorizontalScroll } from "./helpers";
import { E2E_GOOD_SIG, MOCK_PAYPAL_ORIGIN } from "./paypal-env";

/**
 * Paying sellers, end to end against the fake PayPal (e2e/mock-paypal.mjs) and the real database rules
 * (migration 0010). The admin's Pay button needs a signed-in admin with MFA, so here the database step it runs
 * (app.begin_payout) is called directly, and the PayPal call it makes is made to the fake PayPal the same way.
 * Everything after that is the real thing: PayPal's webhook → signature check → status re-read from PayPal →
 * order PAID → the customer's tracking page.
 */
const HOOK = "/api/hooks/paypal";
const headers = (sig: string) => ({
  "user-agent": "PayPal/AUHD-214.0-58434498",
  "paypal-transmission-sig": sig, "paypal-cert-url": "https://api.paypal.com/v1/notifications/certs/CERT-e2e",
  "paypal-auth-algo": "SHA256withRSA", "paypal-transmission-id": randomBytes(8).toString("hex"), "paypal-transmission-time": new Date().toISOString(),
});
const event = (itemId: string, claimed = "SUCCESS") => ({
  id: `WH-${randomBytes(6).toString("hex")}`, event_type: claimed === "SUCCESS" ? "PAYMENT.PAYOUTS-ITEM.SUCCEEDED" : "PAYMENT.PAYOUTS-ITEM.FAILED",
  resource_type: "payouts_item", resource: { payout_item_id: itemId, transaction_status: claimed },
});
const PAYPAL_AUTH = { authorization: "Bearer A21-e2e-access-token" };
const paypalSays = async (request: APIRequestContext, item_id: string, status: string) =>
  expect((await request.post(`${MOCK_PAYPAL_ORIGIN}/__item`, { data: { item_id, status } })).ok()).toBe(true);

test.describe.configure({ mode: "serial" });

test("PayPal webhooks: forged ones are refused, and a seller is marked paid only when PayPal confirms", async ({ page, request }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  test.skip(!process.env.DATABASE_URL, "needs the CI database");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, ssl: false, onnotice: () => {} });
  try {
    // An inspected buyback, owed $300, paid by Venmo.
    const [m] = await sql<{ model_id: string; name: string; gb: number }[]>`
      select o.model_id, dm.name, s.capacity_gb gb from app.price_observations o
      join app.model_storage s on s.id = o.storage_id join app.device_models dm on dm.id = o.model_id
      where o.price_type = 'USED_RESALE' and o.source_name = 'Swappa' order by dm.name, s.capacity_gb limit 1`;
    const tag = randomBytes(4).toString("hex").toUpperCase();
    const trackToken = randomBytes(32).toString("base64url");
    const txnRef = `TX-PAY-${tag}`;
    const [q] = await sql<{ id: string }[]>`insert into app.quotes (quote_number, access_token_hash, model_id, status, inputs, snapshot, standard_offer_cents, expires_at)
      values (${"Q-PAY-" + tag}, ${createHash("sha256").update(randomBytes(16)).digest("hex")}, ${m.model_id}, 'OFFERED',
        ${sql.json({ model: m.name, storageGb: m.gb, condition: "GREAT", financing: "PAID_OFF", lockStatus: "UNLOCKED", originalCarrier: "UNLOCKED" })},
        ${sql.json({ result: { status: "OK", lines: [{ code: "RESALE_BASIS", cents: 40000 }] } })}, 30000, now() + interval '7 days') returning id`;
    const [c] = await sql<{ id: string }[]>`insert into app.customers (name, email, purpose) values ('Pay Tester', ${`e2e-pay-${tag}@example.com`}, 'Buyback transaction') returning id`;
    await sql`insert into app.transactions (txn_ref, access_token_hash, quote_id, customer_id, method, agreed_offer_cents, status, idempotency_key, retain_until, payout_preference)
      values (${txnRef}, ${createHash("sha256").update(trackToken).digest("hex")}, ${q.id}, ${c.id}, 'MAIL_IN', 30000, 'QUOTE_ACCEPTED', ${"e2e-pay-" + tag}, now() + interval '7 years',
        ${sql.json({ method: "VENMO", handle: "@pay-tester" })})`;
    await sql`update app.transactions set status = 'INSPECTION_COMPLETED' where txn_ref = ${txnRef}`;

    // Nothing — not the admin's status menu, not a script — can mark it paid without a confirmed payout.
    await expect(sql`update app.transactions set status = 'PAID' where txn_ref = ${txnRef}`).rejects.toThrow(/only be marked paid once its payout is confirmed/);

    // The admin presses Pay: the database records the attempt first, then PayPal is called with its batch id.
    const [b] = await sql<{ payout_id: string; sender_batch_id: string; amount_cents: number; resend: boolean }[]>`
      select * from app.begin_payout(${txnRef}, 'VENMO', 'USER_HANDLE', 'pay-tester', 'admin:e2e')`;
    expect(b).toMatchObject({ sender_batch_id: `SB-${txnRef}-1`, amount_cents: 30000, resend: false });
    const created = await request.post(`${MOCK_PAYPAL_ORIGIN}/v1/payments/payouts`, {
      headers: PAYPAL_AUTH,
      data: { sender_batch_header: { sender_batch_id: b.sender_batch_id }, items: [{ recipient_type: "USER_HANDLE", receiver: "pay-tester", recipient_wallet: "VENMO",
        amount: { value: "300.00", currency: "USD" }, sender_item_id: txnRef, note: "e2e" }] },
    });
    expect(created.status()).toBe(201);
    const batchId = (await created.json()).batch_header.payout_batch_id as string;
    expect((await sql`select app.payout_sent(${b.payout_id}, ${b.sender_batch_id}, ${batchId}, 'PENDING') ok`)[0].ok).toBe(true);
    const again = await request.post(`${MOCK_PAYPAL_ORIGIN}/v1/payments/payouts`, { headers: PAYPAL_AUTH, data: { sender_batch_header: { sender_batch_id: b.sender_batch_id }, items: [{ receiver: "x", amount: { value: "1.00" } }] } });
    expect(again.status(), "PayPal pays a sender_batch_id once").toBe(400);
    const itemId = ((await (await request.get(`${MOCK_PAYPAL_ORIGIN}/v1/payments/payouts/${batchId}`, { headers: PAYPAL_AUTH })).json()).items[0].payout_item_id) as string;

    // Forged or unsigned deliveries are refused.
    expect((await request.post(HOOK, { headers: headers("forged"), data: event(itemId) })).status()).toBe(401);
    expect((await request.post(HOOK, { data: event(itemId) })).status()).toBe(401);

    // A genuine delivery that *claims* success while PayPal still says PENDING: PayPal's own answer wins.
    const early = await request.post(HOOK, { headers: headers(E2E_GOOD_SIG), data: event(itemId, "SUCCESS") });
    expect(early.status()).toBe(200);
    expect(await early.json()).toMatchObject({ ok: true, result: "UNCHANGED" });
    expect((await sql`select status from app.transactions where txn_ref = ${txnRef}`)[0].status).toBe("PAYOUT_PROCESSING");

    // PayPal completes it.
    await paypalSays(request, itemId, "SUCCESS");
    expect(await (await request.post(HOOK, { headers: headers(E2E_GOOD_SIG), data: event(itemId) })).json()).toMatchObject({ ok: true, result: "PAID" });
    expect(await (await request.post(HOOK, { headers: headers(E2E_GOOD_SIG), data: event(itemId) })).json(), "a replay changes nothing").toMatchObject({ result: "UNCHANGED" });
    const [after] = await sql<{ status: string; payout: string; ref: string; notes: number }[]>`
      select t.status, p.status payout, p.provider_ref ref,
        (select count(*)::int from app.admin_notifications n where n.ref_id = t.id and n.type = 'PAYOUT_SENT') notes
      from app.transactions t join app.payouts p on p.transaction_id = t.id where t.txn_ref = ${txnRef}`;
    expect(after).toEqual({ status: "PAID", payout: "CONFIRMED", ref: itemId, notes: 1 });

    // Other PayPal events are acknowledged and ignored.
    expect(await (await request.post(HOOK, { headers: headers(E2E_GOOD_SIG), data: { event_type: "CHECKOUT.ORDER.APPROVED", resource: {} } })).json()).toMatchObject({ ok: true });

    // The customer sees it.
    await page.goto(`/track/${trackToken}`);
    await expect(page.getByRole("heading", { level: 1, name: "Paid" })).toBeVisible();
    await expect(page.getByText("Paid! $300.00 went to your Venmo.")).toBeVisible();
    await expectNoHorizontalScroll(page);
  } finally {
    await sql.end();
  }
});
