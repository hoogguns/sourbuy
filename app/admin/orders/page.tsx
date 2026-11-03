import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { usd } from "@/lib/paths";
import { buybackLabel } from "@/lib/admin/statuses";
import { Card, PageTitle, Pager, Pill, SearchBox, Table, Td } from "@/components/admin/ui";

const PER = 50;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; page?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const tab = sp.tab === "retail" ? "retail" : "buyback";
  const q = (sp.q ?? "").trim();
  const like = `%${q}%`;
  const page = Math.max(1, Number(sp.page) || 1);
  const sql = db();

  const buyback = tab === "buyback" ? await sql<{ txn_ref: string; status: string; method: string; agreed_offer_cents: number; final_offer_cents: number | null; model: string | null; name: string | null; email: string | null; created_at: Date }[]>`
    select t.txn_ref, t.status, t.method, t.agreed_offer_cents, t.final_offer_cents, q.inputs->>'model' model, c.name, c.email, t.created_at
    from app.transactions t join app.quotes q on q.id = t.quote_id join app.customers c on c.id = t.customer_id
    where ${q} = '' or t.txn_ref ilike ${like} or q.quote_number ilike ${like} or c.email ilike ${like} or c.name ilike ${like} or c.phone ilike ${like} or t.imei_last4 = ${q}
    order by t.created_at desc limit ${PER + 1} offset ${(page - 1) * PER}` : [];
  const retail = tab === "retail" ? await sql<{ order_ref: string; status: string; is_test: boolean; total_cents: number; name: string; email: string; items: number; created_at: Date }[]>`
    select o.order_ref, o.status, o.is_test, o.total_cents, o.name, o.email, (select count(*)::int from app.retail_order_items i where i.order_id = o.id) items, o.created_at
    from app.retail_orders o
    where ${q} = '' or o.order_ref ilike ${like} or o.email ilike ${like} or o.name ilike ${like} or o.phone ilike ${like} or o.tracking ilike ${like}
      or exists (select 1 from app.retail_order_items i join app.inventory_items v on v.id = i.inventory_item_id where i.order_id = o.id and v.stock_ref ilike ${like})
    order by o.created_at desc limit ${PER + 1} offset ${(page - 1) * PER}` : [];
  const base = `/admin/orders?tab=${tab}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  return (
    <div className="space-y-6">
      <PageTitle sub="Buyback orders are phones we're buying; store orders are phones we're selling.">Orders</PageTitle>
      <div className="flex gap-2">
        <Link href="/admin/orders" className={`tap inline-flex items-center rounded-full px-4 font-bold ${tab === "buyback" ? "bg-forest text-lime" : "border-2 border-forest text-forest"}`}>Buyback</Link>
        <Link href="/admin/orders?tab=retail" className={`tap inline-flex items-center rounded-full px-4 font-bold ${tab === "retail" ? "bg-forest text-lime" : "border-2 border-forest text-forest"}`}>Store</Link>
      </div>
      <Card>
        <SearchBox action="/admin/orders" q={q} placeholder={tab === "buyback" ? "Order ref, quote number, name, email, phone, IMEI last 4" : "Order ref, name, email, phone, tracking, stock ref"}>
          <input type="hidden" name="tab" value={tab} />
        </SearchBox>
        {tab === "buyback" ? (
          <>
            <Table head={["Order", "When", "Phone", "Customer", "Method", "Amount", "Status"]}>
              {buyback.slice(0, PER).map((t) => (
                <tr key={t.txn_ref}>
                  <Td><Link className="font-bold underline" href={`/admin/orders/buyback/${t.txn_ref}`}>{t.txn_ref}</Link></Td>
                  <Td>{t.created_at.toLocaleDateString("en-US")}</Td>
                  <Td>{t.model}</Td>
                  <Td>{t.name ?? t.email}</Td>
                  <Td>{t.method.toLowerCase().replace("_", "-")}</Td>
                  <Td>{usd(t.final_offer_cents ?? t.agreed_offer_cents)}</Td>
                  <Td><span className="text-sm font-semibold">{buybackLabel(t.status)}</span></Td>
                </tr>
              ))}
            </Table>
            {buyback.length === 0 && <p className="mt-3 text-stone">No buyback orders yet. Start one from a quote (Quotes → open one → Start a buyback order).</p>}
            <Pager base={base} page={page} more={buyback.length > PER} />
          </>
        ) : (
          <>
            <Table head={["Order", "When", "Customer", "Items", "Total", "Status"]}>
              {retail.slice(0, PER).map((o) => (
                <tr key={o.order_ref}>
                  <Td><Link className="font-bold underline" href={`/admin/orders/retail/${o.order_ref}`}>{o.order_ref}</Link>{o.is_test && <span className="block text-xs text-stone">test</span>}</Td>
                  <Td>{o.created_at.toLocaleDateString("en-US")}</Td>
                  <Td>{o.name}<span className="block text-xs text-stone">{o.email}</span></Td>
                  <Td>{o.items}</Td>
                  <Td>{usd(o.total_cents)}</Td>
                  <Td><Pill s={o.status} /></Td>
                </tr>
              ))}
            </Table>
            {retail.length === 0 && <p className="mt-3 text-stone">No store orders yet.</p>}
            <Pager base={base} page={page} more={retail.length > PER} />
          </>
        )}
      </Card>
    </div>
  );
}
