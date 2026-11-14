import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { usd } from "@/lib/paths";
import { BUYBACK_STATUSES, buybackLabel } from "@/lib/admin/statuses";
import { resolveItemPrice, type RetailCondition } from "@/lib/retail/pricing";
import { Card, Field, Flash, PageTitle, Pill, SubmitButton, Table, Td, inputCls } from "@/components/admin/ui";
import { CopyText } from "@/components/admin/CopyText";
import { updateBuyback } from "../../../_actions/ops";

interface Txn {
  id: string; txn_ref: string; status: string; method: string; agreed_offer_cents: number; final_offer_cents: number | null;
  quote_id: string; quote_number: string; model: string | null; name: string | null; email: string | null; phone: string | null;
  created_at: Date; payout_status: string | null; imei_last4: string | null; same_day_requested: boolean;
  payout_preference: { method?: string; handle?: string } | null; attestations: Record<string, unknown>; photos: number;
}

interface Stock {
  id: string; stock_ref: string; status: string; condition: RetailCondition; price_override_cents: number | null;
  cost_cents: number | null; repair_cost_cents: number; prices: { condition: RetailCondition | null; priceCents: number }[];
}

export default async function BuybackOrderPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ ok?: string; err?: string; link?: string }> }) {
  await requireAdminPage();
  const { ref } = await params;
  const sp = await searchParams;
  const [t] = await db()<Txn[]>`
    select t.id, t.txn_ref, t.status, t.method, t.agreed_offer_cents, t.final_offer_cents, t.quote_id, t.created_at, t.imei_last4,
      t.same_day_requested, t.payout_preference, t.attestations,
      q.quote_number, q.inputs->>'model' model, c.name, c.email, c.phone, p.status payout_status,
      (select count(*)::int from app.photos ph where ph.quote_id = t.quote_id) photos
    from app.transactions t join app.quotes q on q.id = t.quote_id join app.customers c on c.id = t.customer_id
    left join app.payouts p on p.transaction_id = t.id
    where t.txn_ref = ${decodeURIComponent(ref)}`;
  if (!t) notFound();
  const events = await db()<{ status: string; note: string | null; actor: string; created_at: Date }[]>`
    select status, note, actor, created_at from app.transaction_events where transaction_id = ${t.id} order by created_at desc`;
  // The phone this buyback stocked (migration 0008 does it when the device is received).
  const [stock] = await db()<Stock[]>`
    select i.id, i.stock_ref, i.status, i.condition, i.price_override_cents, i.cost_cents, i.repair_cost_cents,
      coalesce((select json_agg(json_build_object('condition', rp.condition, 'priceCents', rp.price_cents)) from app.retail_prices rp
        where rp.model_id = i.model_id and rp.storage_id = i.storage_id), '[]') prices
    from app.inventory_items i where i.source_transaction_id = ${t.id}`;
  const stockPrice = stock ? resolveItemPrice({ priceOverrideCents: stock.price_override_cents, condition: stock.condition }, stock.prices) : null;
  const link = sp.link?.startsWith("/track/") ? sp.link : null;
  const attestedAt = typeof t.attestations?.at === "string" ? new Date(t.attestations.at) : null;

  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle sub={`${t.model} · ${t.method.toLowerCase().replace("_", "-")}${t.same_day_requested ? " (needs a time)" : ""} · from quote ${t.quote_number}`}>{t.txn_ref}</PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      {link && (
        <Card title="Customer tracking link — copy it now">
          <p className="mb-2 text-sm text-stone">We only store a hash of this link, so it can&rsquo;t be shown again. Send it to the customer.</p>
          <CopyText path={link} />
        </Card>
      )}
      {t.status === "QUOTE_ACCEPTED" && t.method === "MAIL_IN" && (
        <p className="rounded-xl bg-lemon p-3 text-sm font-semibold">Next: buy a prepaid label, email it to the customer, then set the status to &ldquo;Awaiting shipment&rdquo; with the tracking number in the note.</p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Money">
          <p className="text-3xl font-extrabold text-forest">{usd(t.final_offer_cents ?? t.agreed_offer_cents)}</p>
          <p className="text-sm text-stone">Agreed {usd(t.agreed_offer_cents)}{t.final_offer_cents !== null && ` · after inspection ${usd(t.final_offer_cents)}`}</p>
          <p className="mt-2 text-sm">Pay to: {t.payout_preference?.method ? `${t.payout_preference.method.toLowerCase()} · ${t.payout_preference.handle}` : "ask the customer"}</p>
          <p className="mt-1 text-sm">Payout: {t.payout_status ? t.payout_status.toLowerCase() : "not started — no payout provider connected yet"}</p>
        </Card>
        <Card title="Customer">
          <p>{t.name}</p>
          {t.email && <a className="block underline" href={`mailto:${t.email}?subject=${encodeURIComponent(`Your Sour Buy order ${t.txn_ref}`)}`}>{t.email}</a>}
          {t.phone && <a className="block underline" href={`tel:${t.phone}`}>{t.phone}</a>}
          <p className="mt-2 text-sm text-stone">IMEI ends {t.imei_last4 ?? "—"} · {t.photos} photo{t.photos === 1 ? "" : "s"}</p>
          {attestedAt && <p className="text-sm text-stone">Ownership, lost/stolen, paid-off and Activation Lock confirmed {attestedAt.toLocaleString("en-US", { timeZone: "America/Denver" })}</p>}
          <Link className="mt-2 inline-block text-sm font-bold underline" href={`/admin/quotes/${t.quote_id}`}>See the quote and photos</Link>
        </Card>
      </div>
      <Card title="In the store">
        {stock ? (
          <p>
            <Link className="font-bold text-forest underline" href={`/admin/inventory/${stock.id}`}>{stock.stock_ref}</Link> <Pill s={stock.status} />
            {" "}· store price <strong>{stockPrice === null ? "none — hidden" : usd(stockPrice)}</strong>
            {stockPrice !== null && stock.cost_cents !== null && <> · margin <strong>{usd(stockPrice - stock.cost_cents - stock.repair_cost_cents)}</strong></>}
          </p>
        ) : t.status === "CANCELLED" ? (
          <p className="text-stone">Cancelled — the phone went back to its owner, so it isn&rsquo;t in stock.</p>
        ) : (
          <p className="text-stone">The phone is added to inventory automatically when you mark it &ldquo;Device received&rdquo;, and listed once inspection is completed (or sent to refurbishing first if the quote expected repairs).</p>
        )}
      </Card>
      <form action={updateBuyback}>
        <Card title={`Status: ${buybackLabel(t.status)}`}>
          <input type="hidden" name="ref" value={t.txn_ref} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New status">
              <select name="status" defaultValue={t.status} className={inputCls}>
                {BUYBACK_STATUSES.filter(([s]) => s !== "PAID").map(([s, l]) => <option key={s} value={s}>{l}</option>)}
              </select>
            </Field>
            <Field label="Final offer after inspection ($)" hint="Only if inspection changed the price."><input name="finalUsd" inputMode="decimal" className={inputCls} /></Field>
          </div>
          <div className="mt-4"><Field label="Note — the customer sees this on their tracking page"><textarea name="note" rows={2} className={inputCls} /></Field></div>
          {t.email && (
            <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" name="notify" defaultChecked className="h-5 w-5" /> Email the customer about this update</label>
          )}
          <div className="mt-4"><SubmitButton>Update</SubmitButton></div>
        </Card>
      </form>
      <Card title="History">
        <Table head={["When", "Status", "Note", "By"]}>
          {events.map((e, i) => <tr key={i}><Td>{e.created_at.toLocaleString("en-US", { timeZone: "America/Denver" })}</Td><Td>{buybackLabel(e.status)}</Td><Td>{e.note}</Td><Td className="text-xs text-stone">{e.actor.startsWith("admin:") ? "admin" : e.actor}</Td></tr>)}
        </Table>
      </Card>
    </div>
  );
}
