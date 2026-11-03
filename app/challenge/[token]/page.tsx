import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/security";
import { ChallengeForm } from "@/components/ChallengeForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Challenge our offer", robots: { index: false, follow: false } };

const usd = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const gb = (n: number) => (n >= 1024 ? `${n / 1024}TB` : `${n}GB`);
const BAT: Record<string, string> = { "100": "100%", "96_99": "96–99%", "94_95": "94–95%", "90_93": "90–93%", "85_89": "85–89%", BELOW_85: "Below 85%", UNKNOWN: "Not sure" };

interface ChallengeQuote {
  quote_number: string;
  created_at: Date;
  standard_offer_cents: number | null;
  inputs: { model: string; storageGb: number; color: string; originalCarrier: string; lockStatus: string; battery: string; condition: string; defects?: string[] };
}

export default async function ChallengePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token)) notFound();
  const [q] = await db()<ChallengeQuote[]>`
    select quote_number, created_at, standard_offer_cents, inputs from app.quotes where access_token_hash = ${sha256(token)}`;
  if (!q || q.standard_offer_cents === null) notFound();
  const i = q.inputs;

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <h1 className="text-3xl font-extrabold tracking-tight text-forest sm:text-4xl">Someone offered you more? Well, that&rsquo;s embarrassing.</h1>
      <p className="mt-3 text-lg text-ink/80">We&rsquo;ve been wrong before. Once. Allegedly. Give us a chance to make it right.</p>

      <section aria-label="Your quote" className="mt-6 rounded-2xl border border-forest/10 bg-white p-4 text-sm">
        <p className="font-bold text-forest">We&rsquo;ve attached your quote — no need to retype anything.</p>
        <dl className="mt-2 grid grid-cols-[8rem_1fr] gap-y-1">
          <dt className="text-stone">Quote</dt><dd>{q.quote_number}</dd>
          <dt className="text-stone">Device</dt><dd>{i.model} · {gb(i.storageGb)} · {i.color}</dd>
          <dt className="text-stone">Carrier</dt><dd>{i.originalCarrier} · {i.lockStatus === "UNLOCKED" ? "unlocked" : i.lockStatus === "LOCKED" ? "locked" : "lock unconfirmed"}</dd>
          <dt className="text-stone">Battery</dt><dd>{BAT[i.battery] ?? i.battery}</dd>
          <dt className="text-stone">Condition</dt><dd>{String(i.condition).toLowerCase()}{i.defects?.length ? ` + ${i.defects.length} issue(s)` : ""}</dd>
          <dt className="text-stone">Our mail-in offer</dt><dd className="font-bold">{usd(q.standard_offer_cents)}</dd>
          <dt className="text-stone">Quoted</dt><dd>{new Date(q.created_at).toLocaleString("en-US", { timeZone: "America/Denver" })}</dd>
        </dl>
      </section>

      <ChallengeForm token={token} />
      <p className="mt-6 text-sm text-stone">
        We review every challenge by hand and aim to reply within 12 hours. We can&rsquo;t promise to beat every offer — some don&rsquo;t survive a close look at fees,
        conditions, or payment timing — but we&rsquo;ll always tell you why.
      </p>
    </div>
  );
}
