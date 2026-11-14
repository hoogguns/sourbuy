import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { gbLabel, usd } from "@/lib/paths";
import { resolveItemPrice, type RetailCondition } from "@/lib/retail/pricing";
import { Card, Field, Flash, PageTitle, Pill, SubmitButton, Table, Td, inputCls } from "@/components/admin/ui";
import { updateInventory } from "../../_actions/retail";

const STATUSES = ["INTAKE", "REFURBISHING", "READY", "LISTED", "RESERVED", "SOLD", "RETURNED", "SCRAPPED"];

export default async function InventoryItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sql = db();
  const [i] = await sql<{ id: string; stock_ref: string; model: string; gb: number; color: string | null; condition: string; battery_health: number | null; carrier: string | null; lock_status: string; imei_last4: string | null; status: string; cost_cents: number | null; repair_cost_cents: number; price_override_cents: number | null; location: string | null; notes: string | null; model_id: string; storage_id: string; created_at: Date; listed_at: Date | null; sold_at: Date | null; txn_ref: string | null; txn_status: string | null }[]>`
    select i.*, m.name model, s.capacity_gb gb, c.name color, t.txn_ref, t.status txn_status from app.inventory_items i
    join app.device_models m on m.id = i.model_id join app.model_storage s on s.id = i.storage_id left join app.model_colors c on c.id = i.color_id
    left join app.transactions t on t.id = i.source_transaction_id
    where i.id = ${id}`;
  if (!i) notFound();
  const prices = await sql<{ condition: RetailCondition | null; priceCents: number }[]>`select condition, price_cents "priceCents" from app.retail_prices where model_id = ${i.model_id} and storage_id = ${i.storage_id}`;
  const listPrice = resolveItemPrice({ priceOverrideCents: null, condition: i.condition as RetailCondition }, prices);
  const storePrice = resolveItemPrice({ priceOverrideCents: i.price_override_cents, condition: i.condition as RetailCondition }, prices);
  const history = await sql<{ old_cents: number | null; new_cents: number | null; source: string; changed_at: Date }[]>`
    select old_cents, new_cents, source, changed_at from app.retail_price_history where inventory_item_id = ${id} order by changed_at desc limit 20`;
  const orders = await sql<{ order_ref: string; status: string; price_cents: number; live: boolean }[]>`
    select o.order_ref, o.status, oi.price_cents, oi.live from app.retail_order_items oi join app.retail_orders o on o.id = oi.order_id where oi.inventory_item_id = ${id} order by o.created_at desc`;
  const next =
    i.status === "INTAKE" ? "Just arrived. It lists itself once the buyback is marked “Inspection completed” (or you can set the status yourself)."
    : i.status === "REFURBISHING" ? `The quote expected ${usd(i.repair_cost_cents)} of repairs. Fixed it? Set the status to “listed” and it goes in the store.`
    : i.status === "LISTED" && storePrice === null ? "Listed, but there's no price for this model yet, so it's hidden. Add an override below or a list price on Retail prices."
    : null;

  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle sub={`${i.model} ${gbLabel(i.gb)} · ${i.color ?? "color unknown"}${i.imei_last4 ? ` · IMEI …${i.imei_last4}` : ""}`}>
        {i.stock_ref} <Pill s={i.status} />
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      {next && <p className="rounded-xl bg-lemon p-3 text-sm font-semibold">{next}</p>}
      <Card>
        <p>
          Store price: <strong>{storePrice === null ? "none — hidden" : usd(storePrice)}</strong>
          {" "}· list price {usd(listPrice)}
          {i.cost_cents !== null && storePrice !== null && <> · margin <strong>{usd(storePrice - i.cost_cents - i.repair_cost_cents)}</strong></>}
        </p>
        {i.txn_ref && (
          <p className="mt-2 text-sm text-stone">
            Bought through <Link className="font-bold text-forest underline" href={`/admin/orders/buyback/${encodeURIComponent(i.txn_ref)}`}>{i.txn_ref}</Link>
            {i.txn_status && <> (buyback: {i.txn_status.toLowerCase().replace(/_/g, " ")})</>} and stocked automatically.
          </p>
        )}
      </Card>
      <form action={updateInventory}>
        <Card title="Edit">
          <input type="hidden" name="id" value={i.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status">
              <select name="status" defaultValue={i.status} className={inputCls}>{STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}</select>
            </Field>
            <Field label="Condition">
              <select name="condition" defaultValue={i.condition} className={inputCls}>{["EXCELLENT", "GREAT", "GOOD", "FAIR"].map((c) => <option key={c} value={c}>{c.toLowerCase()}</option>)}</select>
            </Field>
            <Field label="Price override ($)" hint="Blank = use the list price for this model/storage."><input name="overrideUsd" defaultValue={i.price_override_cents === null ? "" : i.price_override_cents / 100} inputMode="decimal" className={inputCls} /></Field>
            <Field label="Battery health %"><input name="battery" defaultValue={i.battery_health ?? ""} inputMode="numeric" className={inputCls} /></Field>
            <Field label="What we paid ($)"><input name="costUsd" defaultValue={i.cost_cents === null ? "" : i.cost_cents / 100} inputMode="decimal" className={inputCls} /></Field>
            <Field label="Repair costs ($)"><input name="repairUsd" defaultValue={i.repair_cost_cents ? i.repair_cost_cents / 100 : ""} inputMode="decimal" className={inputCls} /></Field>
            <Field label="Location"><input name="location" defaultValue={i.location ?? ""} className={inputCls} /></Field>
          </div>
          <div className="mt-4"><Field label="Notes"><textarea name="notes" rows={3} defaultValue={i.notes ?? ""} className={inputCls} /></Field></div>
          <div className="mt-5"><SubmitButton>Save</SubmitButton></div>
        </Card>
      </form>
      {orders.length > 0 && (
        <Card title="Orders">
          <Table head={["Order", "Status", "Price", ""]}>
            {orders.map((o) => <tr key={o.order_ref}><Td className="font-semibold">{o.order_ref}</Td><Td><Pill s={o.status} /></Td><Td>{usd(o.price_cents)}</Td><Td>{o.live ? "" : "test"}</Td></tr>)}
          </Table>
        </Card>
      )}
      <Card title="Price history">
        {history.length === 0 ? <p className="text-stone">No override changes yet.</p> : (
          <Table head={["When", "From", "To", "How"]}>
            {history.map((h, n) => <tr key={n}><Td>{h.changed_at.toLocaleString("en-US", { timeZone: "America/Denver" })}</Td><Td>{usd(h.old_cents)}</Td><Td>{usd(h.new_cents)}</Td><Td>{h.source.toLowerCase()}</Td></tr>)}
          </Table>
        )}
        <p className="mt-3 text-xs text-stone">Added {i.created_at.toLocaleDateString("en-US")}{i.listed_at ? ` · listed ${i.listed_at.toLocaleDateString("en-US")}` : ""}{i.sold_at ? ` · sold ${i.sold_at.toLocaleDateString("en-US")}` : ""}</p>
      </Card>
    </div>
  );
}
