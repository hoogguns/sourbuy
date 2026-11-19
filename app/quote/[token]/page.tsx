import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/security";
import type { PricingResult } from "@/lib/pricing/types";
import { CopyLink } from "@/components/CopyLink";
import { PhotoUpload } from "@/components/PhotoUpload";
import { getViewer } from "@/lib/auth";
import { photosEnabled } from "@/lib/photos";
import { saveQuoteToAccount } from "@/app/account/actions";
import { displayDetail } from "@/lib/market-label";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your offer", robots: { index: false, follow: false } };

const usd = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const gb = (n: number) => (n >= 1024 ? `${n / 1024}TB` : `${n}GB`);

interface QuoteRow {
  id: string;
  quote_number: string;
  status: string;
  inputs: { model: string; storageGb: number; color: string; condition: string; battery: string; lockStatus: string; defects: string[]; financing?: string };
  snapshot: { result: PricingResult; eligibility: { city: string; area: string; bookingOpen: boolean } | null };
  standard_offer_cents: number | null;
  dropoff_offer_cents: number | null;
  courier_offer_cents: number | null;
  created_at: Date;
  expires_at: Date;
  user_id: string | null;
  open_txn: boolean;
  photo_kinds: string[] | null;
}

export default async function QuotePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { token } = await params;
  const { saved } = await searchParams;
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token)) notFound();
  const [q] = await db()<QuoteRow[]>`
    select q.id, q.quote_number, q.status, q.inputs, q.snapshot, q.standard_offer_cents, q.dropoff_offer_cents, q.courier_offer_cents,
      q.created_at, q.expires_at, q.user_id,
      exists (select 1 from app.transactions t where t.quote_id = q.id and t.status <> 'CANCELLED') open_txn,
      (select array_agg(distinct p.kind) from app.photos p where p.quote_id = q.id) photo_kinds
    from app.quotes q where q.access_token_hash = ${sha256(token)}`;
  if (!q) notFound();
  const viewer = await getViewer();
  const mine = !!q.user_id && q.user_id === viewer.userId;

  const r = q.snapshot.result;
  const expired = new Date(q.expires_at).getTime() <= Date.now();
  const elig = q.snapshot.eligibility;
  const spec = `${q.inputs.model} · ${gb(q.inputs.storageGb)} · ${q.inputs.color}`;
  const canAccept = r.status === "OK" && !expired && !q.open_txn && q.inputs.financing !== "RESTRICTED";
  const sameDay: { label: string; cents: number; pct: number; how: string }[] =
    r.status === "OK" && r.dropoffOfferCents !== null && r.courierOfferCents !== null && r.dropoffPct !== null && r.courierPct !== null
      ? [
          { label: "Same-day drop-off", cents: r.dropoffOfferCents, pct: r.dropoffPct, how: "Meet at an approved spot; inspection, then payout." },
          { label: "Same-day courier", cents: r.courierOfferCents, pct: r.courierPct, how: "We come to you; inspection on the spot, then payout." },
        ]
      : [];

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <p className="text-sm font-semibold text-stone">Quote {q.quote_number}</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-forest sm:text-4xl">{spec}</h1>
      {expired && <p className="mt-4 rounded-xl bg-sour/10 p-3 font-semibold text-sour">This quote expired on {new Date(q.expires_at).toLocaleDateString("en-US")}. Start a new one for today&rsquo;s price.</p>}
      {q.open_txn && <p className="mt-4 rounded-xl bg-lime/60 p-3 font-semibold text-forest">You&rsquo;ve accepted this offer. Your tracking link is in your confirmation email.</p>}

      {r.status === "OK" ? (
        <>
          <div className="mt-6 space-y-3">
            <div className="rounded-[var(--radius-card)] bg-forest p-6 text-cream">
              <p className="text-sm font-bold uppercase tracking-wide text-lime">Standard mail-in</p>
              <p className="mt-1 text-5xl font-extrabold">{usd(r.standardOfferCents)}</p>
              <p className="mt-2 text-sm text-cream/80">Comparing us with another buyer? Use this number. That&rsquo;s the apples-to-apples price.</p>
            </div>
            {sameDay.length > 0 && elig && (
              <div className="grid gap-3 sm:grid-cols-2">
                {sameDay.map((o) => (
                  <div key={o.label} className="rounded-[var(--radius-card)] border-2 border-forest/15 bg-white p-5">
                    <p className="text-sm font-bold uppercase tracking-wide text-stone">{o.label}</p>
                    <p className="mt-1 text-3xl font-extrabold text-forest">{usd(o.cents)}</p>
                    <p className="mt-1 text-sm text-ink/70">
                      {usd(r.standardOfferCents - o.cents)} less than mail-in ({Math.round(o.pct * 100)}% for same-day handling)
                    </p>
                    <p className="mt-2 text-sm text-ink/70">{o.how}</p>
                  </div>
                ))}
              </div>
            )}
            {elig && (
              <p className="text-sm text-stone">
                Same-day around {elig.city}: {elig.bookingOpen ? "pick a time when you accept." : "we're not booking appointments yet — we'll confirm a real time with you before you commit."} Payout happens only after the
                in-person inspection and once our payment provider confirms it.
              </p>
            )}
            {canAccept && (
              <Link href={`/quote/${token}/accept`} className="tap flex w-full items-center justify-center rounded-full bg-lime px-6 py-4 text-lg font-extrabold text-forest ring-2 ring-forest">
                Accept this offer
              </Link>
            )}
            {/* Right under Accept: someone with a better offer in hand should see the way to it before they leave. */}
            {!expired && !q.open_txn && (
              <Link href={`/challenge/${token}`} className="tap flex w-full items-center justify-center rounded-full border-2 border-forest bg-lemon px-5 py-3 text-center font-bold text-forest hover:bg-lime">
                The other guys offered more. Can you beat it?
              </Link>
            )}
          </div>

          <section className="mt-8" aria-labelledby="why">
            <h2 id="why" className="text-xl font-extrabold text-forest">Why this number</h2>
            <dl className="mt-3 divide-y divide-forest/10 rounded-2xl border border-forest/10 bg-white text-sm">
              {r.lines.map((l) => (
                <div key={l.code} className="flex items-start justify-between gap-4 p-3">
                  <dt>
                    <span className="font-semibold">{l.label}</span>
                    {l.detail && <span className="block text-xs text-stone">{displayDetail(l.detail)}</span>}
                  </dt>
                  <dd className={`font-bold tabular-nums ${l.cents < 0 ? "text-sour" : "text-forest"}`}>{l.cents < 0 ? `−${usd(-l.cents)}` : usd(l.cents)}</dd>
                </div>
              ))}
              <div className="flex justify-between p-3 font-extrabold"><dt>Standard offer (rounded down to whole dollars)</dt><dd>{usd(r.standardOfferCents)}</dd></div>
            </dl>
            {r.suppressedDefects.length > 0 && (
              <p className="mt-2 text-sm text-stone">Not charged twice: {r.suppressedDefects.map((s) => s.reason.toLowerCase()).join("; ")}.</p>
            )}
            {r.warnings.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm text-ink/80">{r.warnings.map((w) => <li key={w}>• {w}</li>)}</ul>
            )}
          </section>
        </>
      ) : (
        <div className="mt-6 rounded-[var(--radius-card)] bg-lemon p-6">
          <p className="text-xl font-extrabold text-forest">{r.status === "MANUAL_REVIEW" ? "This one needs a human." : "We can't make an offer on this one."}</p>
          <p className="mt-2 text-ink/80">{r.reason}</p>
          <p className="mt-2 text-ink/80">We&rsquo;d rather tell you that than show you a made-up number.</p>
          <Link href={`/contact?ref=${q.quote_number}`} className="tap mt-4 inline-flex items-center rounded-full bg-forest px-5 font-bold text-lime">Ask for a manual quote</Link>
        </div>
      )}

      <p className="mt-6 text-sm text-stone">
        Issued {new Date(q.created_at).toLocaleString("en-US", { timeZone: "America/Denver" })} · valid until {new Date(q.expires_at).toLocaleDateString("en-US", { timeZone: "America/Denver" })} · final price confirmed at inspection.
      </p>

      {photosEnabled() && !expired && (
        <div className="mt-8">
          <PhotoUpload token={token} scope="quote" existing={q.photo_kinds ?? []}
            title={r.status === "OK" ? "Add photos (optional)" : "Add photos so we can price it by hand"} />
        </div>
      )}

      <div className="mt-8 grid gap-3">
        <Link href="/sell" className="tap inline-flex items-center justify-center rounded-full border-2 border-forest px-5 font-bold text-forest">Change device details</Link>
        <CopyLink />
        {mine || saved ? (
          <p className="text-center text-sm font-semibold text-forest">Saved to your account.</p>
        ) : !q.user_id ? (
          <form action={saveQuoteToAccount.bind(null, token)}>
            <button type="submit" className="tap w-full rounded-full border-2 border-forest/30 px-5 font-bold text-forest">
              {viewer.userId ? "Save to my account" : "Sign in to save this quote"}
            </button>
          </form>
        ) : null}
        <div className="flex flex-wrap justify-center gap-4 text-sm">
          <Link href={`/contact?ref=${q.quote_number}`} className="tap inline-flex items-center font-semibold text-forest underline">Ask a question</Link>
          <Link href="/condition-guide" className="tap inline-flex items-center font-semibold text-forest underline">Condition policy</Link>
        </div>
      </div>
    </div>
  );
}
