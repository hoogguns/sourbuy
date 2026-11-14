import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { gbLabel, usd } from "@/lib/paths";
import { resolveItemPrice, type RetailCondition } from "@/lib/retail/pricing";
import { Card, Flash, PageTitle, Pager, Pill, Table, Td, btnCls, btnGhost, inputCls } from "@/components/admin/ui";

const STATUSES = ["INTAKE", "REFURBISHING", "READY", "LISTED", "RESERVED", "SOLD", "RETURNED", "SCRAPPED"];
const PER = 50;

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string; ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const status = STATUSES.includes(sp.status ?? "") ? sp.status! : "";
  const page = Math.max(1, Number(sp.page) || 1);
  const sql = db();
  const rows = await sql<{ id: string; stock_ref: string; model: string; gb: number; color: string | null; condition: RetailCondition; status: string; cost_cents: number | null; repair_cost_cents: number; price_override_cents: number | null; prices: { condition: RetailCondition | null; priceCents: number }[]; created_at: Date; imei_last4: string | null; txn_ref: string | null }[]>`
    select i.id, i.stock_ref, m.name model, s.capacity_gb gb, c.name color, i.condition, i.status, i.cost_cents, i.repair_cost_cents, i.price_override_cents, i.created_at, i.imei_last4, t.txn_ref,
      coalesce((select json_agg(json_build_object('condition', rp.condition, 'priceCents', rp.price_cents)) from app.retail_prices rp
        where rp.model_id = i.model_id and rp.storage_id = i.storage_id), '[]') prices
    from app.inventory_items i
    join app.device_models m on m.id = i.model_id join app.model_storage s on s.id = i.storage_id
    left join app.model_colors c on c.id = i.color_id
    left join app.transactions t on t.id = i.source_transaction_id
    where (${status} = '' or i.status = ${status})
      and (${q} = '' or i.stock_ref ilike ${"%" + q + "%"} or m.name ilike ${"%" + q + "%"} or i.imei_last4 = ${q} or i.notes ilike ${"%" + q + "%"} or t.txn_ref ilike ${"%" + q + "%"})
    order by i.created_at desc limit ${PER + 1} offset ${(page - 1) * PER}`;
  const counts = await sql<{ status: string; n: number }[]>`select status, count(*)::int n from app.inventory_items group by status`;
  const more = rows.length > PER;
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}) }).toString();

  return (
    <div className="space-y-6">
      <PageTitle sub="One row per physical phone. Every phone we buy lands here by itself when its buyback is marked “Device received”, and lists itself after inspection (or goes to refurbishing first if the quote expected repairs). A phone shows in the store only when it's LISTED and has a price (its own override, or the list price for its model and storage).">
        Inventory
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/inventory/new" className={btnCls}>Add a phone by hand</Link>
        <Link href="/admin/export?kind=INVENTORY_PRICE" className={btnGhost}>Download prices sheet</Link>
        <span className="flex flex-wrap items-center gap-2 text-sm">
          {STATUSES.map((s) => {
            const n = counts.find((c) => c.status === s)?.n ?? 0;
            return n ? <Link key={s} href={`/admin/inventory?status=${s}`} className="underline">{s.toLowerCase()} {n}</Link> : null;
          })}
        </span>
      </div>
      <Card>
        <form action="/admin/inventory" className="mb-4 flex flex-wrap gap-2">
          <input name="q" defaultValue={q} placeholder="Stock ref, buyback ref, model, IMEI last 4, notes" className={`${inputCls} max-w-sm`} aria-label="Search inventory" />
          <select name="status" defaultValue={status} className={`${inputCls} w-40`} aria-label="Status">
            <option value="">Any status</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}
          </select>
          <button className={btnGhost}>Search</button>
        </form>
        <Table head={["Stock ref", "Phone", "Condition", "Status", "Cost", "Store price", "Margin"]}>
          {rows.slice(0, PER).map((r) => {
            const price = resolveItemPrice({ priceOverrideCents: r.price_override_cents, condition: r.condition }, r.prices);
            const cost = r.cost_cents === null ? null : r.cost_cents + r.repair_cost_cents;
            return (
              <tr key={r.id}>
                <Td>
                  <Link className="font-bold underline" href={`/admin/inventory/${r.id}`}>{r.stock_ref}</Link>
                  {r.txn_ref && <span className="block text-xs text-stone">from {r.txn_ref}</span>}
                </Td>
                <Td>{r.model} {gbLabel(r.gb)} <span className="text-stone">{r.color}</span>{r.imei_last4 && <span className="block text-xs text-stone">IMEI …{r.imei_last4}</span>}</Td>
                <Td>{r.condition.toLowerCase()}</Td>
                <Td><Pill s={r.status} /></Td>
                <Td>{usd(cost)}</Td>
                <Td>{price === null ? <span className="text-sour">no price — hidden</span> : usd(price)}{r.price_override_cents !== null && <span className="block text-xs text-stone">override</span>}</Td>
                <Td>{price !== null && cost !== null ? usd(price - cost) : "—"}</Td>
              </tr>
            );
          })}
        </Table>
        {rows.length === 0 && <p className="mt-4 text-stone">Nothing here yet. Phones show up as soon as a buyback is marked &ldquo;Device received&rdquo;.</p>}
        <Pager base={`/admin/inventory${qs ? `?${qs}` : ""}`} page={page} more={more} />
      </Card>
    </div>
  );
}
