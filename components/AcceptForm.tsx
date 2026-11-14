"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ATTESTATIONS, PAYOUT_METHODS } from "@/lib/accept-copy";
import { US_STATES } from "@/lib/shipping/states";

export interface AcceptOption { method: "MAIL_IN" | "DROPOFF" | "COURIER"; label: string; cents: number; how: string }

const usd = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const field = "w-full rounded-2xl border-2 border-forest/20 bg-white px-4 py-3 text-lg outline-none focus:border-forest";
const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().replace(/-/g, "") : `${Date.now()}${Math.random().toString(36).slice(2)}`).padEnd(20, "0");

export function AcceptForm({ token, options, defaultEmail, financingWarning }: { token: string; options: AcceptOption[]; defaultEmail: string; financingWarning: boolean }) {
  const router = useRouter();
  const [method, setMethod] = useState<AcceptOption["method"]>("MAIL_IN");
  const [payout, setPayout] = useState<(typeof PAYOUT_METHODS)[number][0]>("VENMO");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string[] | undefined>>({});
  // One key per page load: a double tap or a retry after a network blip can't create two orders.
  const idem = useRef(newKey());
  const chosen = options.find((o) => o.method === method) ?? options[0];

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    const attest = Object.fromEntries(ATTESTATIONS.map(([k]) => [k, f.get(`a_${k}`) === "on"]));
    if (Object.values(attest).some((v) => !v)) {
      setError("Please tick every box. Each one is something we have to be sure of before we can buy a phone.");
      return;
    }
    setBusy(true); setError(null); setFields({});
    try {
      const r = await fetch("/api/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token, method, attest, idem: idem.current,
          name: f.get("name"), email: f.get("email"), phone: f.get("phone") ?? "", imei: f.get("imei"),
          payoutMethod: payout, payoutHandle: f.get("payoutHandle"),
          // Mail-in only: it goes on the prepaid USPS label.
          address: method === "MAIL_IN"
            ? { street1: f.get("street1"), street2: f.get("street2") ?? "", city: f.get("city"), state: f.get("state"), zip: f.get("zip") }
            : undefined,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "Something went wrong. Your quote is safe — try again."); setFields(d.fields ?? {}); return; }
      router.push(`${d.track}?welcome=1${d.emailed ? "&emailed=1" : ""}`);
    } catch {
      setError("Network hiccup. Nothing was charged or sent — try again.");
    } finally {
      setBusy(false);
    }
  }

  const err = (k: string) => fields[k]?.[0];

  return (
    <form onSubmit={submit} className="mt-6 space-y-8" noValidate>
      <fieldset>
        <legend className="text-lg font-extrabold text-forest">How should it get to us?</legend>
        <div className="mt-3 grid gap-3">
          {options.map((o) => (
            <label key={o.method} className={`tap flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 ${method === o.method ? "border-forest bg-lime" : "border-forest/15 bg-white"}`}>
              <input type="radio" name="method" value={o.method} checked={method === o.method} onChange={() => setMethod(o.method)} className="mt-1 h-5 w-5 accent-[#173B30]" />
              <span className="min-w-0">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-bold text-ink">{o.label}</span>
                  <span className="text-xl font-extrabold text-forest">{usd(o.cents)}</span>
                </span>
                <span className="mt-0.5 block text-sm text-ink/70">{o.how}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-lg font-extrabold text-forest">Who&rsquo;s selling?</legend>
        <p className="text-sm text-ink/70">We use these only to run this order and pay you. No newsletters.</p>
        <label className="block"><span className="font-semibold">Name</span>
          <input name="name" autoComplete="name" required className={`${field} mt-1`} aria-invalid={!!err("name")} />
          {err("name") && <span className="text-sm font-semibold text-sour">{err("name")}</span>}
        </label>
        <label className="block"><span className="font-semibold">Email</span>
          <input name="email" type="email" inputMode="email" autoComplete="email" defaultValue={defaultEmail} required className={`${field} mt-1`} aria-invalid={!!err("email")} />
          <span className="mt-1 block text-xs text-stone">Your shipping label and tracking link go here.</span>
          {err("email") && <span className="text-sm font-semibold text-sour">{err("email")}</span>}
        </label>
        <label className="block"><span className="font-semibold">Phone <span className="font-normal text-stone">(optional)</span></span>
          <input name="phone" type="tel" inputMode="tel" autoComplete="tel" className={`${field} mt-1`} />
        </label>
      </fieldset>

      {method === "MAIL_IN" && (
        <fieldset className="space-y-4">
          <legend className="text-lg font-extrabold text-forest">Where are you mailing it from?</legend>
          <p className="text-sm text-ink/70">This goes on your free prepaid USPS label, so it can find its way back to you if anything goes wrong.</p>
          <label className="block"><span className="font-semibold">Street address</span>
            <input name="street1" autoComplete="address-line1" className={`${field} mt-1`} aria-invalid={!!err("address")} />
          </label>
          <label className="block"><span className="font-semibold">Apt, suite, unit <span className="font-normal text-stone">(optional)</span></span>
            <input name="street2" autoComplete="address-line2" className={`${field} mt-1`} />
          </label>
          <label className="block"><span className="font-semibold">City</span>
            <input name="city" autoComplete="address-level2" className={`${field} mt-1`} aria-invalid={!!err("address")} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="font-semibold">State</span>
              <select name="state" autoComplete="address-level1" defaultValue="UT" className={`${field} mt-1`}>
                {US_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="block"><span className="font-semibold">ZIP</span>
              <input name="zip" inputMode="numeric" autoComplete="postal-code" maxLength={10} className={`${field} mt-1`} aria-invalid={!!err("address")} />
            </label>
          </div>
          {err("address") && <span className="text-sm font-semibold text-sour">{err("address")}</span>}
        </fieldset>
      )}

      <fieldset className="space-y-2">
        <legend className="text-lg font-extrabold text-forest">The phone&rsquo;s IMEI</legend>
        <p className="text-sm text-ink/70">Dial <span className="font-mono font-bold">*#06#</span> on the phone, or Settings → General → About. We use it to check the phone isn&rsquo;t blocked. We never store the full number.</p>
        <input name="imei" inputMode="numeric" autoComplete="off" pattern="[0-9 -]*" maxLength={20} placeholder="15 digits" required className={`${field} font-mono tracking-wider`} aria-label="IMEI" aria-invalid={!!err("imei")} />
        {err("imei") && <span className="text-sm font-semibold text-sour">{err("imei")}</span>}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-extrabold text-forest">Where should the money go?</legend>
        <div className="grid grid-cols-3 gap-2">
          {PAYOUT_METHODS.map(([v, l]) => (
            <button key={v} type="button" aria-pressed={payout === v} onClick={() => setPayout(v)}
              className={`tap rounded-xl border-2 px-2 font-bold ${payout === v ? "border-forest bg-lime" : "border-forest/15 bg-white"}`}>{l}</button>
          ))}
        </div>
        <label className="block"><span className="font-semibold">{PAYOUT_METHODS.find(([v]) => v === payout)?.[2]}</span>
          <input name="payoutHandle" autoComplete="off" className={`${field} mt-1`} aria-invalid={!!err("payoutHandle")} />
          {err("payoutHandle") && <span className="text-sm font-semibold text-sour">{err("payoutHandle")}</span>}
        </label>
        <p className="text-xs text-stone">We pay after inspection. Your tracking page only says &ldquo;Paid&rdquo; once the payment has actually gone through.</p>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-lg font-extrabold text-forest">The fine print, in plain English</legend>
        {financingWarning && (
          <p className="rounded-xl bg-lemon p-3 text-sm">You told us the phone might not be paid off. That&rsquo;s fine for a quote, but we can only buy it once it is. Tick the box below only if it&rsquo;s paid off now.</p>
        )}
        {ATTESTATIONS.map(([k, label]) => (
          <label key={k} className="tap flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-forest/15 bg-white px-4 py-3">
            <input type="checkbox" name={`a_${k}`} className="mt-1 h-5 w-5 shrink-0 accent-[#173B30]" />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>

      {error && <p role="alert" className="rounded-xl bg-sour/10 p-3 font-semibold text-sour">{error}</p>}

      <div>
        <button type="submit" disabled={busy} className="tap w-full rounded-full bg-forest px-6 py-4 text-lg font-extrabold text-lime disabled:opacity-60">
          {busy ? "Locking it in…" : `Accept ${usd(chosen.cents)}`}
        </button>
        <p className="mt-3 text-center text-sm text-stone">The final price is confirmed at inspection. If it&rsquo;s in better shape than you said, it goes up.</p>
      </div>
    </form>
  );
}
