import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/security";
import { getViewer } from "@/lib/auth";
import { gbLabel } from "@/lib/paths";
import { AcceptForm, type AcceptOption } from "@/components/AcceptForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Accept your offer", robots: { index: false, follow: false } };

interface Row {
  id: string;
  quote_number: string;
  status: string;
  inputs: { model: string; storageGb: number; color: string; financing?: string };
  snapshot: { eligibility: { city: string; bookingOpen: boolean } | null };
  standard_offer_cents: number | null;
  dropoff_offer_cents: number | null;
  courier_offer_cents: number | null;
  same_day_eligible: boolean;
  expires_at: Date;
  open_txn: boolean;
}

export default async function AcceptPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token)) notFound();
  const [q] = await db()<Row[]>`
    select q.id, q.quote_number, q.status, q.inputs, q.snapshot, q.standard_offer_cents, q.dropoff_offer_cents, q.courier_offer_cents,
      q.same_day_eligible, q.expires_at,
      exists (select 1 from app.transactions t where t.quote_id = q.id and t.status <> 'CANCELLED') open_txn
    from app.quotes q where q.access_token_hash = ${sha256(token)}`;
  if (!q) notFound();
  const viewer = await getViewer();
  const spec = `${q.inputs.model} · ${gbLabel(q.inputs.storageGb)} · ${q.inputs.color}`;
  const expired = q.expires_at.getTime() <= Date.now();
  const back = `/quote/${token}`;

  const blocked =
    q.open_txn ? "This quote has already been accepted. Your tracking link is in your confirmation email — or contact us with your quote number."
    : expired ? "This quote has expired. Prices move, so start a fresh one for today's number."
    : q.status !== "OFFERED" || q.standard_offer_cents === null ? "This quote doesn't have an instant offer, so it can't be accepted online."
    : q.inputs.financing === "RESTRICTED" ? "We can't buy phones that are reported lost, stolen or blocked."
    : null;

  const elig = q.snapshot.eligibility;
  const options: AcceptOption[] = [
    { method: "MAIL_IN", label: "Standard mail-in", cents: q.standard_offer_cents ?? 0, how: "We email you a prepaid label. Pack it, drop it off, done." },
  ];
  if (q.same_day_eligible && elig) {
    if (q.dropoff_offer_cents !== null) options.push({ method: "DROPOFF", label: "Same-day drop-off", cents: q.dropoff_offer_cents, how: `Meet us at an approved spot near ${elig.city}. We confirm a real time with you first.` });
    if (q.courier_offer_cents !== null) options.push({ method: "COURIER", label: "Same-day courier", cents: q.courier_offer_cents, how: "We come to you. We confirm a real time with you first." });
  }

  return (
    <div className="mx-auto max-w-xl px-4 pb-24 pt-8">
      <p className="text-sm font-semibold text-stone">Quote {q.quote_number}</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-forest">Let&rsquo;s make it official</h1>
      <p className="mt-2 text-ink/75">{spec}</p>
      {blocked ? (
        <div className="mt-6 rounded-[var(--radius-card)] bg-lemon p-5">
          <p className="font-bold text-forest">{blocked}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href={back} className="tap inline-flex items-center rounded-full border-2 border-forest px-5 font-bold text-forest">Back to the quote</Link>
            <Link href="/sell" className="tap inline-flex items-center rounded-full bg-forest px-5 font-bold text-lime">New quote</Link>
          </div>
        </div>
      ) : (
        <AcceptForm
          token={token}
          options={options}
          defaultEmail={viewer.email ?? ""}
          financingWarning={q.inputs.financing === "FINANCED" || q.inputs.financing === "UNKNOWN"}
        />
      )}
    </div>
  );
}
