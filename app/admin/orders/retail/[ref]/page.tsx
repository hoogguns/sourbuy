import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { gbLabel, usd } from "@/lib/paths";
import { RETAIL_ADMIN_STATUSES } from "@/lib/admin/statuses";
import { Card, Field, Flash, PageTitle, Pill, SubmitButton, Table, Td, inputCls } from "@/components/admin/ui";
import { updateRetailOrder } from "../../../_actions/ops";

export default async function RetailOrderPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const { ref } = await params;
  const sp = await searchParams;
  const [o] = await db()<{ id: string; order_ref: string; status: string; is_test: boolean; name: string; email: string; phone: string | null; shipping: Record<string, string>; subtotal_cents: number; shipping_cents: number; tax_cents: number | null; total_cents: number; tracking: string | null; payment_ref: string | null; created_at: Date }[]>`
    select * from app.retail_orders where order_ref = ${decodeURIComponent(ref)}`;
  if (!o) notFound();
  const items = await db()<{ id: string; stock_ref: string; model: string; gb: number; condition: string; price_cents: number; live: boolean }[]>`
    select v.id, v.stock_ref, m.name model, s.capacity_gb gb, v.condition, i.price_cents, i.live
    from app.retail_order_items i join app.inventory_items v on v.id = i.inventory_item_id
    join app.device_models m on m.id = v.model_id join app.model_storage s on s.id = v.storage_id where i.order_id = ${o.id}`;
  const events = await db()<{ status: string; note: string | null; actor: string; created_at: Date }[]>`
    select status, note, actor, created_at from app.retail_order_events where order_id = ${o.id} order by created_at desc`;
  const a = o.shipping;

  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle sub={o.created_at.toLocaleString("en-US", { timeZone: "America/Denver" })}>{o.order_ref} <Pill s={o.status} /> {o.is_test && <span className="text-base text-stone">(test — no payment)</span>}</PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Ship to">
          <p>{o.name}</p>
          <p className="text-sm">{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.zip}</p>
          <a className="mt-2 block underline" href={`mailto:${o.email}`}>{o.email}</a>
          {o.phone && <a className="block underline" href={`tel:${o.phone}`}>{o.phone}</a>}
        </Card>
        <Card title="Money">
          <p>Subtotal {usd(o.subtotal_cents)} · shipping {usd(o.shipping_cents)} · tax {o.tax_cents === null ? "not calculated" : usd(o.tax_cents)}</p>
          <p className="mt-1 text-2xl font-extrabold text-forest">{usd(o.total_cents)}</p>
          <p className="text-sm text-stone">{o.payment_ref ? `Payment ${o.payment_ref}` : "No payment recorded"}</p>
        </Card>
      </div>
      <Card title="Items">
        <Table head={["Stock ref", "Phone", "Condition", "Price"]}>
          {items.map((i) => <tr key={i.id}><Td><Link className="font-bold underline" href={`/admin/inventory/${i.id}`}>{i.stock_ref}</Link></Td><Td>{i.model} {gbLabel(i.gb)}</Td><Td>{i.condition.toLowerCase()}</Td><Td>{usd(i.price_cents)}</Td></tr>)}
        </Table>
      </Card>
      <form action={updateRetailOrder}>
        <Card title="Update">
          <input type="hidden" name="ref" value={o.order_ref} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status">
              <select name="status" defaultValue={o.status === "PAID" ? "FULFILLING" : o.status} className={inputCls}>
                {RETAIL_ADMIN_STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase().replace(/_/g, " ")}</option>)}
              </select>
            </Field>
            <Field label="Tracking number"><input name="tracking" defaultValue={o.tracking ?? ""} className={inputCls} /></Field>
          </div>
          <div className="mt-4"><Field label="Note"><textarea name="note" rows={2} className={inputCls} /></Field></div>
          <div className="mt-4"><SubmitButton>Save</SubmitButton></div>
        </Card>
      </form>
      <Card title="History">
        <Table head={["When", "Status", "Note"]}>
          {events.map((e, i) => <tr key={i}><Td>{e.created_at.toLocaleString("en-US", { timeZone: "America/Denver" })}</Td><Td>{e.status.toLowerCase().replace(/_/g, " ")}</Td><Td>{e.note}</Td></tr>)}
        </Table>
      </Card>
    </div>
  );
}
