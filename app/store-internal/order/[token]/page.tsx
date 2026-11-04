import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/security";
import { gbLabel, storeBase, usd } from "@/lib/paths";

export default async function OrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token)) notFound();
  const [o] = await db()<{ id: string; order_ref: string; status: string; is_test: boolean; total_cents: number; tracking: string | null; created_at: Date }[]>`
    select id, order_ref, status, is_test, total_cents, tracking, created_at from app.retail_orders where access_token_hash = ${sha256(token)}`;
  if (!o) notFound();
  const items = await db()<{ model: string; gb: number; condition: string; price_cents: number }[]>`
    select m.name model, s.capacity_gb gb, v.condition, i.price_cents from app.retail_order_items i
    join app.inventory_items v on v.id = i.inventory_item_id join app.device_models m on m.id = v.model_id join app.model_storage s on s.id = v.storage_id
    where i.order_id = ${o.id}`;
  return (
    <div className="max-w-xl">
      <p className="text-sm font-semibold text-stone">Order {o.order_ref}</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-forest">{o.is_test ? "Test order received" : "Thanks — order received"}</h1>
      {o.is_test && <p className="mt-3 text-ink/75">Payments are off, so nothing was charged and nothing will ship. This shows the checkout works end to end.</p>}
      <ul className="mt-6 divide-y divide-forest/10 rounded-2xl border border-forest/10 bg-white">
        {items.map((i, n) => <li key={n} className="flex justify-between gap-3 p-4"><span>{i.model} {gbLabel(i.gb)} · {i.condition.toLowerCase()}</span><span className="font-bold">{usd(i.price_cents)}</span></li>)}
        <li className="flex justify-between gap-3 p-4 font-extrabold"><span>Total</span><span>{usd(o.total_cents)}</span></li>
      </ul>
      {o.tracking && <p className="mt-4">Tracking: <strong>{o.tracking}</strong></p>}
      <p className="mt-4 text-sm text-stone">Bookmark this page to check on your order.</p>
      <Link href={storeBase()} className="tap mt-4 inline-flex items-center font-bold text-forest underline">Keep browsing</Link>
    </div>
  );
}
