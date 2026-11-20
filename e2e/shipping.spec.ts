import { expect, test, type APIRequestContext } from "@playwright/test";
import postgres from "postgres";
import { createHash, randomBytes } from "node:crypto";
import { ATTESTATIONS } from "../lib/accept-copy";
import { webhookToken } from "../lib/shipping/core";
import { expectNoHorizontalScroll, randomImei } from "./helpers";
import { E2E_SHIPPO_TOKEN, MOCK_SHIPPO_ORIGIN } from "./shippo-env";

/**
 * Mail-in labels end to end, against the fake Shippo (e2e/mock-shippo.mjs): accepting a mail-in offer buys a
 * USPS pay-on-use return label, the tracking page shows it, and USPS scans (via the webhook) move the order to
 * "in transit" and then "device received" — which stocks the phone (migration 0008).
 */
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const RECEIVING = { name: "Sour Buy", street1: "100 Receiving Way", city: "Salt Lake City", state: "UT", zip: "84101", email: "labels-e2e@example.com" };
const HOOK = `/api/hooks/shippo?token=${webhookToken(E2E_SHIPPO_TOKEN)}`;
const ip = () => `192.0.2.${Math.floor(Math.random() * 250) + 1}`;

async function uspsSays(request: APIRequestContext, tracking_number: string, status: string) {
  expect((await request.post(`${MOCK_SHIPPO_ORIGIN}/__set`, { data: { tracking_number, status } })).ok()).toBe(true);
}
/** Shippo's webhook body. Note it may claim anything: the app looks the real status up itself. */
const hook = (request: APIRequestContext, tracking_number: string, claimed = "DELIVERED", url = HOOK) =>
  request.post(url, { headers: { "user-agent": "python-requests/2.32" }, data: { event: "track_updated", test: true, data: { tracking_number, tracking_status: { status: claimed } } } });

test.describe.configure({ mode: "serial" });

test("a mail-in accept needs the customer's address", async ({ request, baseURL }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  const r = await request.post("/api/accept", {
    headers: { origin: baseURL!, "user-agent": IPHONE_UA, "x-forwarded-for": ip() },
    data: { token: "a".repeat(43), method: "MAIL_IN", name: "No Address", email: "na@example.com", imei: randomImei(), payoutMethod: "VENMO", payoutHandle: "@na",
      attest: Object.fromEntries(ATTESTATIONS.map(([k]) => [k, true])), idem: randomBytes(12).toString("hex") },
  });
  expect(r.status()).toBe(400);
  expect((await r.json()).error).toBe("Add the address you'll mail it from");
});

test("mail-in: a pay-on-use USPS label is made on accept, and USPS scans move the order along", async ({ page, request, baseURL }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  test.skip(!process.env.DATABASE_URL, "needs the CI database");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, ssl: false, onnotice: () => {} });
  try {
    await sql`insert into app.settings (key, value) values ('receiving_address', ${sql.json(RECEIVING)})
      on conflict (key) do update set value = excluded.value`;

    // A quote that has an instant offer, for a phone the seed has market data for (so it can be stocked later).
    const [m] = await sql<{ model_id: string; name: string; gb: number }[]>`
      select o.model_id, dm.name, s.capacity_gb gb from app.price_observations o
      join app.model_storage s on s.id = o.storage_id join app.device_models dm on dm.id = o.model_id
      where o.price_type = 'USED_RESALE' and o.source_name = 'Swappa' order by dm.name, s.capacity_gb limit 1`;
    const quoteToken = randomBytes(32).toString("base64url");
    const tag = randomBytes(4).toString("hex");
    await sql`insert into app.quotes (quote_number, access_token_hash, model_id, status, inputs, snapshot, standard_offer_cents, expires_at)
      values (${"Q-SHIP-" + tag}, ${createHash("sha256").update(quoteToken).digest("hex")}, ${m.model_id}, 'OFFERED',
        ${sql.json({ model: m.name, storageGb: m.gb, condition: "GREAT", financing: "PAID_OFF", lockStatus: "UNLOCKED", originalCarrier: "UNLOCKED" })},
        ${sql.json({ result: { status: "OK", lines: [{ code: "RESALE_BASIS", cents: 40000 }] } })}, 30000, now() + interval '7 days')`;

    const accepted = await request.post("/api/accept", {
      headers: { origin: baseURL!, "user-agent": IPHONE_UA, "x-forwarded-for": ip() },
      data: {
        token: quoteToken, method: "MAIL_IN", name: "Label Tester", email: `e2e-label-${tag}@example.com`, phone: "", imei: randomImei(),
        payoutMethod: "VENMO", payoutHandle: "@label-tester", attest: Object.fromEntries(ATTESTATIONS.map(([k]) => [k, true])),
        idem: `e2e-label-${tag}-${randomBytes(6).toString("hex")}`,
        address: { street1: "742 Evergreen Ter", street2: "", city: "Ogden", state: "UT", zip: "84401" },
      },
    });
    expect(accepted.status(), await accepted.text()).toBe(200);
    const { txnRef, track, label: made } = await accepted.json();
    expect(made, "label made straight away").toBe(true);

    // What we asked Shippo for: a *return* label (pay-on-use), outbound direction us → customer, with our token.
    // Our side carries an email: real Shippo refuses the label without one (the fake does too).
    const sent = await (await request.get(`${MOCK_SHIPPO_ORIGIN}/__last`)).json();
    expect(sent.auth).toBe(`ShippoToken ${E2E_SHIPPO_TOKEN}`);
    expect(sent.body.extra).toEqual({ is_return: true });
    expect(sent.body.address_from).toMatchObject({ city: "Salt Lake City", state: "UT", zip: "84101", country: "US", email: RECEIVING.email });
    expect(sent.body.address_to).toMatchObject({ name: "Label Tester", street1: "742 Evergreen Ter", city: "Ogden", zip: "84401" });
    expect(sent.body.parcels[0]).toMatchObject({ length: 8, width: 6, height: 3, weight: 1, distance_unit: "in", mass_unit: "lb" });

    const [l] = await sql<{ tracking_number: string; label_url: string; status: string; is_return: boolean; test_mode: boolean; rate_cents: number; service: string; txn_status: string; ship_city: string }[]>`
      select l.tracking_number, l.label_url, l.status, l.is_return, l.test_mode, l.rate_cents, l.service, t.status txn_status, t.ship_from->>'city' ship_city
      from app.shipping_labels l join app.transactions t on t.id = l.transaction_id where t.txn_ref = ${txnRef}`;
    expect(l).toMatchObject({ status: "CREATED", is_return: true, test_mode: true, rate_cents: 540, service: "USPS Ground Advantage", txn_status: "AWAITING_SHIPMENT", ship_city: "Ogden" });

    // The customer's tracking page: print button, tracking number, test-label warning, nothing off-screen.
    await page.goto(`${track}?welcome=1`);
    await expect(page.getByRole("heading", { name: "Your prepaid USPS label" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Print my USPS label" })).toHaveAttribute("href", l.label_url);
    await expect(page.getByText(l.tracking_number).first()).toBeVisible();
    await expect(page.getByText(/Test label/)).toBeVisible();
    await expect(page.getByText(/Print your prepaid USPS label above/)).toBeVisible();
    await expectNoHorizontalScroll(page);

    // Webhooks: a wrong token is refused; the bot guard doesn't get in the way of a script calling.
    expect((await hook(request, l.tracking_number, "DELIVERED", "/api/hooks/shippo?token=nope")).status()).toBe(401);
    expect((await hook(request, "NOTOURS1234567890")).status()).toBe(200);

    // The body claims DELIVERED, but Shippo (the fake) says TRANSIT: the app believes Shippo.
    await uspsSays(request, l.tracking_number, "TRANSIT");
    const r1 = await (await hook(request, l.tracking_number, "DELIVERED")).json();
    expect(r1).toMatchObject({ ok: true, changed: true, buyback: "SHIPMENT_IN_TRANSIT" });
    expect((await hook(request, l.tracking_number)).ok()).toBe(true);
    expect((await (await hook(request, l.tracking_number)).json()).changed, "a replay changes nothing").toBe(false);

    await uspsSays(request, l.tracking_number, "DELIVERED");
    expect(await (await hook(request, l.tracking_number)).json()).toMatchObject({ changed: true, buyback: "DEVICE_RECEIVED" });
    const [after] = await sql<{ status: string; stocked: number; arrived: number }[]>`
      select t.status,
        (select count(*)::int from app.inventory_items i where i.source_transaction_id = t.id) stocked,
        (select count(*)::int from app.admin_notifications n where n.ref_id = t.id and n.type = 'PHONE_ARRIVED') arrived
      from app.transactions t where t.txn_ref = ${txnRef}`;
    expect(after).toEqual({ status: "DEVICE_RECEIVED", stocked: 1, arrived: 1 });

    // A late "in transit" scan can't drag anything backwards.
    await uspsSays(request, l.tracking_number, "TRANSIT");
    expect((await (await hook(request, l.tracking_number)).json()).changed).toBe(false);
    expect((await sql`select status from app.transactions where txn_ref = ${txnRef}`)[0].status).toBe("DEVICE_RECEIVED");

    // Once it's arrived, the tracking page stops offering the label but still shows the tracking number.
    await page.goto(track);
    await expect(page.getByRole("heading", { level: 1, name: "Device received" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Print my USPS label" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: l.tracking_number })).toBeVisible();
  } finally {
    await sql`update app.settings set value = 'null'::jsonb where key = 'receiving_address'`.catch(() => {});
    await sql.end();
  }
});
