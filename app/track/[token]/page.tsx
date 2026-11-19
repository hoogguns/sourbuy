import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/security";
import { usd } from "@/lib/paths";
import { BUYBACK_STATUSES, buybackLabel } from "@/lib/admin/statuses";
import { photosEnabled } from "@/lib/photos";
import { CopyLink } from "@/components/CopyLink";
import { PhotoUpload } from "@/components/PhotoUpload";
import { prepSteps } from "@/lib/accept-copy";
import { uspsTrackingUrl } from "@/lib/shipping/core";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Track your order", robots: { index: false, follow: false } };

const OPEN = new Set(["QUOTE_ACCEPTED", "AWAITING_SHIPMENT", "PICKUP_SCHEDULED", "DROPOFF_SCHEDULED", "ACTION_REQUIRED"]);

/** Customer-facing buyback tracking. Access is by the secret link only — never by the guessable order number. */
export default async function TrackPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ welcome?: string; emailed?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token)) notFound();
  const [t] = await db()<{ id: string; txn_ref: string; status: string; method: string; agreed_offer_cents: number; final_offer_cents: number | null; model: string | null; payout: string | null; photo_kinds: string[] | null }[]>`
    select t.id, t.txn_ref, t.status, t.method, t.agreed_offer_cents, t.final_offer_cents, q.inputs->>'model' model, p.status payout,
      (select array_agg(distinct ph.kind) from app.photos ph where ph.quote_id = t.quote_id) photo_kinds
    from app.transactions t join app.quotes q on q.id = t.quote_id left join app.payouts p on p.transaction_id = t.id
    where t.access_token_hash = ${sha256(token)}`;
  if (!t) notFound();
  const events = await db()<{ status: string; note: string | null; created_at: Date }[]>`
    select status, note, created_at from app.transaction_events where transaction_id = ${t.id} order by created_at desc`;
  // "Paid" is only shown once the payout provider has confirmed it.
  const status = t.status === "PAID" && t.payout !== "CONFIRMED" ? "PAYOUT_PROCESSING" : t.status;
  const order = BUYBACK_STATUSES.findIndex(([s]) => s === status);
  const mailIn = t.method === "MAIL_IN";
  // The prepaid USPS label, if one's been made (migration 0009). Pay-on-use: free for the customer, and for us unless it's used.
  const [label] = mailIn
    ? await db()<{ tracking_number: string; label_url: string; status: string; test_mode: boolean }[]>`
        select tracking_number, label_url, status, test_mode from app.shipping_labels
        where transaction_id = ${t.id} and status not in ('CANCELLED', 'REFUND_REQUESTED', 'REFUNDED') order by created_at desc limit 1`
    : [];
  const toPrint = label && ["CREATED", "PRE_TRANSIT"].includes(label.status) && OPEN.has(t.status);

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <p className="text-sm font-semibold text-stone">Order {t.txn_ref}</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-forest">{buybackLabel(status)}</h1>
      <p className="mt-2 text-ink/75">{t.model} · {mailIn ? "mail-in" : t.method === "DROPOFF" ? "same-day drop-off" : "same-day courier"} · {usd(t.final_offer_cents ?? t.agreed_offer_cents)}</p>
      {t.final_offer_cents !== null && t.final_offer_cents !== t.agreed_offer_cents && (
        <p className="mt-2 rounded-xl bg-lemon p-3 text-sm">After inspection the offer changed from {usd(t.agreed_offer_cents)} to {usd(t.final_offer_cents)}. We&rsquo;ll walk you through why before anything is final.</p>
      )}

      {toPrint && (
        <section aria-labelledby="label-h" className="mt-6 rounded-[var(--radius-card)] border-2 border-forest bg-white p-5">
          <h2 id="label-h" className="text-xl font-extrabold text-forest">Your prepaid USPS label</h2>
          <p className="mt-1 text-ink/80">Print it, tape it to a small padded box, and drop it at any post office or hand it to your mail carrier. It&rsquo;s free for you.</p>
          {label.test_mode && <p className="mt-2 rounded-xl bg-lemon p-2 text-sm font-semibold">Test label — USPS won&rsquo;t accept this one.</p>}
          <a href={label.label_url} target="_blank" rel="noopener noreferrer" className="tap mt-4 flex w-full items-center justify-center rounded-full bg-forest px-6 py-3 text-lg font-extrabold text-lime">
            Print my USPS label
          </a>
          <p className="mt-3 break-all text-sm text-stone">Tracking: <a className="font-mono underline" href={uspsTrackingUrl(label.tracking_number)} target="_blank" rel="noopener noreferrer">{label.tracking_number}</a></p>
        </section>
      )}
      {label && !toPrint && (
        <p className="mt-4 break-all text-sm text-stone">USPS tracking: <a className="font-mono underline" href={uspsTrackingUrl(label.tracking_number)} target="_blank" rel="noopener noreferrer">{label.tracking_number}</a></p>
      )}

      {sp.welcome && (
        <section aria-labelledby="next" className="mt-6 rounded-[var(--radius-card)] border-2 border-forest bg-lime/50 p-5">
          <h2 id="next" className="text-xl font-extrabold text-forest">Done. Here&rsquo;s what happens next.</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-ink/90">
            {mailIn ? (
              <>
                {label ? (
                  <li>Print your prepaid USPS label above{sp.emailed ? " (it's in your email too)" : ""}.</li>
                ) : (
                  <li>We email you a prepaid shipping label. <strong>Please don&rsquo;t ship until it arrives.</strong></li>
                )}
                <li>Before you pack it: {prepSteps(t.model)}. Take out the SIM.</li>
                <li>Pack it snugly — a small box with padding beats an envelope.</li>
                <li>We inspect it, confirm the price, and pay you. This page updates at every step.</li>
              </>
            ) : (
              <>
                <li>We get in touch to confirm a real time and place. Nothing is booked until we both confirm it.</li>
                <li>Before we meet: {prepSteps(t.model)}.</li>
                <li>We inspect it on the spot (usually about five minutes), confirm the price, and pay you.</li>
              </>
            )}
          </ol>
          <p className="mt-4 text-sm font-semibold text-forest">
            {sp.emailed ? "We've emailed you this link too. " : "Save this page — it's your private tracking link and we can't show it again. "}
            Anyone with the link can see this order, so keep it to yourself.
          </p>
          <div className="mt-3"><CopyLink label="Save my tracking link" title="My Sour Buy order" /></div>
        </section>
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

      {photosEnabled() && OPEN.has(t.status) && (
        <div className="mt-8">
          <PhotoUpload token={token} scope="track" existing={t.photo_kinds ?? []} title="Add photos before you send it (optional)" />
        </div>
      )}
      <p className="mt-8 text-sm text-stone">Questions? Reply to any email from us, or use the contact page with your order number.</p>
    </div>
  );
}
