import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { STORE_ORIGIN, STORE_SECRET } from "./store-env";

/**
 * Every phone we buy stocks itself in the store (migration 0008, a trigger on app.transactions).
 * This walks a real buyback through its statuses in the CI database, the way the admin order page does,
 * and checks the phone appears in (and leaves) the hidden store served by the second app server.
 */
const viaCaddy = { "x-forwarded-proto": "https", "x-forwarded-host": "sourbuy.example" };
const storeHome = async (request: import("@playwright/test").APIRequestContext) => {
  const res = await request.get(`${STORE_ORIGIN}/${STORE_SECRET}`, { headers: viaCaddy });
  expect(res.status()).toBe(200);
  return res.text();
};

test.describe.configure({ mode: "serial" });

test("a bought phone stocks itself, lists itself after inspection, and leaves stock if the buyback is cancelled", async ({ request }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  test.skip(!process.env.DATABASE_URL, "needs the CI database");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, ssl: false, onnotice: () => {} });
  const tag = randomBytes(4).toString("hex").toUpperCase();
  try {
    // Any phone the seed has a (non-anomaly) Swappa sale for.
    const [m] = await sql<{ model_id: string; storage_id: string; gb: number; name: string; color: string | null }[]>`
      select o.model_id, o.storage_id, s.capacity_gb gb, dm.name,
        (select c.name from app.model_colors c where c.model_id = o.model_id order by c.name limit 1) color
      from app.price_observations o join app.model_storage s on s.id = o.storage_id join app.device_models dm on dm.id = o.model_id
      where o.price_type = 'USED_RESALE' and o.source_name = 'Swappa' and coalesce(o.notes, '') not ilike '%ANOMALY%'
      order by dm.name, s.capacity_gb limit 1`;
    expect(m, "the CI seed has market data").toBeTruthy();
    const [{ expected }] = await sql<{ expected: number }[]>`
      select coalesce((select price_cents from app.retail_prices where model_id = ${m.model_id} and storage_id = ${m.storage_id} and condition is null),
        app.round_to_x9(app.market_retail_cents(${m.model_id}, ${m.storage_id}))) expected`;

    const inputs = { model: m.name, storageGb: m.gb, color: m.color, condition: "GREAT", lockStatus: "UNLOCKED", originalCarrier: "UNLOCKED" };
    const snapshot = { result: { status: "OK", lines: [{ code: "RESALE_BASIS", cents: 40000 }, { code: "MARGIN", cents: -8000 }] } };
    const [q] = await sql<{ id: string }[]>`
      insert into app.quotes (quote_number, access_token_hash, model_id, status, inputs, snapshot, standard_offer_cents, expires_at)
      values (${"Q-E2E-" + tag}, ${"e2e-q-" + tag}, ${m.model_id}, 'OFFERED', ${sql.json(inputs)}, ${sql.json(snapshot)}, 32000, now() + interval '7 days') returning id`;
    const [c] = await sql<{ id: string }[]>`insert into app.customers (name, email, purpose) values ('E2E', ${`e2e-${tag}@example.com`}, 'Buyback transaction') returning id`;
    const [t] = await sql<{ id: string }[]>`
      insert into app.transactions (txn_ref, access_token_hash, quote_id, customer_id, method, agreed_offer_cents, idempotency_key)
      values (${"TX-E2E-" + tag}, ${"e2e-t-" + tag}, ${q.id}, ${c.id}, 'MAIL_IN', 32000, ${"e2e-i-" + tag}) returning id`;
    const item = async () => (await sql<{ stock_ref: string; status: string; cost_cents: number; condition: string }[]>`
      select stock_ref, status, cost_cents, condition from app.inventory_items where source_transaction_id = ${t.id}`)[0];
    const setStatus = (s: string) => sql`update app.transactions set status = ${s} where id = ${t.id}`;

    await setStatus("AWAITING_SHIPMENT");
    expect(await item(), "nothing in stock before the phone arrives").toBeUndefined();

    await setStatus("DEVICE_RECEIVED");
    const received = await item();
    expect(received).toMatchObject({ status: "INTAKE", cost_cents: 32000, condition: "GREAT" });
    expect(received.stock_ref).toMatch(/^INV-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
    expect(await storeHome(request), "not in the store until inspected").not.toContain(`/item/${received.stock_ref}`);

    await sql`update app.transactions set final_offer_cents = 30000, status = 'INSPECTION_COMPLETED' where id = ${t.id}`;
    expect(await item()).toMatchObject({ status: "LISTED", cost_cents: 30000, stock_ref: received.stock_ref });
    const [{ price }] = await sql<{ price: number }[]>`
      select price_cents price from app.retail_prices where model_id = ${m.model_id} and storage_id = ${m.storage_id} and condition is null`;
    expect(price, "store price = the market price rounded to $X9").toBe(expected);

    const html = await storeHome(request);
    expect(html, "listed and priced → in the store").toContain(`/item/${received.stock_ref}`);
    const page = await request.get(`${STORE_ORIGIN}/${STORE_SECRET}/item/${received.stock_ref}`, { headers: viaCaddy });
    expect(page.status()).toBe(200);
    expect(await page.text()).toContain(m.name);

    await setStatus("PAYOUT_PROCESSING");
    expect((await sql`select 1 from app.inventory_items where source_transaction_id = ${t.id}`).length, "still exactly one row").toBe(1);

    await setStatus("CANCELLED");
    expect(await item(), "cancelled → back to its owner, out of stock").toBeUndefined();
    expect(await storeHome(request)).not.toContain(`/item/${received.stock_ref}`);

    await sql`delete from app.transactions where id = ${t.id}`;
    await sql`delete from app.quotes where id = ${q.id}`;
    await sql`delete from app.customers where id = ${c.id}`;
  } finally {
    await sql.end();
  }
});
