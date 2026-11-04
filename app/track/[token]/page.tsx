import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/security";
import { usd } from "@/lib/paths";
import { BUYBACK_STATUSES, buybackLabel } from "@/lib/admin/statuses";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Track your order", robots: { index: false, follow: false } };

/** Customer-facing buyback tracking. Access is by the secret link only — never by the guessable order number. */
export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token)) notFound();
  const [t] = await db()<{ id: string; txn_ref: string; status: string; method: string; agreed_offer_cents: number; final_offer_cents: number | null; model: string | null; payout: string | null }[]>`
    select t.id, t.txn_ref, t.status, t.method, t.agreed_offer_cents, t.final_offer_cents, q.inputs->>'model' model, p.status payout
    from app.transactions t join app.quotes q on q.id = t.quote_id left join app.payouts p on p.transaction_id = t.id
    where t.access_token_hash = ${sha256(token)}`;
  if (!t) notFound();
  const events = await db()<{ status: string; note: string | null; created_at: Date }[]>`
    select status, note, created_at from app.transaction_events where transaction_id = ${t.id} order by created_at desc`;
  // "Paid" is only shown once the payout provider has confirmed it.
  const status = t.status === "PAID" && t.payout !== "CONFIRMED" ? "PAYOUT_PROCESSING" : t.status;
  const order = BUYBACK_STATUSES.findIndex(([s]) => s === status);

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <p className="text-sm font-semibold text-stone">Order {t.txn_ref}</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-forest">{buybackLabel(status)}</h1>
      <p className="mt-2 text-ink/75">{t.model} · {t.method === "MAIL_IN" ? "mail-in" : t.method === "DROPOFF" ? "same-day drop-off" : "same-day courier"} · {usd(t.final_offer_cents ?? t.agreed_offer_cents)}</p>
      {t.final_offer_cents !== null && t.final_offer_cents !== t.agreed_offer_cents && (
        <p className="mt-2 rounded-xl bg-lemon p-3 text-sm">After inspection the offer changed from {usd(t.agreed_offer_cents)} to {usd(t.final_offer_cents)}. We&rsquo;ll walk you through why before anything is final.</p>
      )}
      <div className="mt-6 h-2 w-full overflow-hidden rounded-full bg-mist" aria-hidden>
        <div className="h-full rounded-full bg-forest" style={{ width: `${Math.max(8, ((order + 1) / (BUYBACK_STATUSES.length - 1)) * 100)}%` }} />
      </div>
      <ol className="mt-8 space-y-4 border-l-2 border-forest/15 pl-5">
        {events.map((e, i) => (
          <li key={i}>
            <p className="font-bold">{buybackLabel(e.status === "PAID" && t.payout !== "CONFIRMED" ? "PAYOUT_PROCESSING" : e.status)}</p>
            {e.note && <p className="text-sm text-ink/75">{e.note}</p>}
            <p className="text-xs text-stone">{e.created_at.toLocaleString("en-US", { timeZone: "America/Denver" })}</p>
          </li>
        ))}
      </ol>
      <p className="mt-8 text-sm text-stone">Questions? Reply to the message that brought you here, or use the contact page with your order number.</p>
    </div>
  );
}
