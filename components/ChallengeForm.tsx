"use client";
import { useState } from "react";

const field = "mt-1 w-full rounded-xl border-2 border-forest/20 bg-white px-4 py-3 text-base outline-none focus:border-forest";

export function ChallengeForm({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<string | null>(null);
  const [method, setMethod] = useState("EMAIL");

  if (ticket)
    return (
      <div role="status" className="mt-6 rounded-[var(--radius-card)] bg-lime p-6">
        <p className="text-xl font-extrabold text-forest">Challenge received.</p>
        <p className="mt-1">Your ticket is <span className="font-mono font-bold">{ticket}</span>. A real person is looking at it — target reply within 12 hours.</p>
      </div>
    );

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/challenge", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token,
          competitorName: f.get("competitorName"),
          competitorUrl: f.get("competitorUrl") || "",
          competitorOfferUsd: Number(f.get("competitorOffer")),
          samePaymentTiming: f.get("samePaymentTiming"),
          hasConditions: f.get("hasConditions"),
          contactMethod: method,
          email: f.get("email") || "",
          phone: f.get("phone") || "",
          message: f.get("message") || undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        const first = d.issues ? Object.values(d.issues as Record<string, string[]>)[0]?.[0] : null;
        return setError(first ?? d.error ?? "Something went wrong.");
      }
      setTicket(d.ticketRef);
    } catch {
      setError("Network hiccup — please try again.");
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <label className="block font-semibold">Who offered more?
        <input name="competitorName" required minLength={2} maxLength={80} className={field} placeholder="Buyer's name" />
      </label>
      <label className="block font-semibold">Link to their offer <span className="font-normal text-stone">(optional)</span>
        <input name="competitorUrl" type="url" inputMode="url" className={field} placeholder="https://" />
      </label>
      <label className="block font-semibold">Their standard (mail-in) offer, in dollars
        <input name="competitorOffer" required type="number" inputMode="decimal" min={1} max={10000} step="1" className={field} placeholder="350" />
      </label>
      <fieldset>
        <legend className="font-semibold">Do they pay on a similar timeline (after mailing and inspection)?</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {[["YES", "Yes"], ["NO", "No"], ["NOT_SURE", "Not sure"]].map(([v, l]) => (
            <label key={v} className="tap flex items-center justify-center gap-2 rounded-xl border-2 border-forest/15 bg-white px-2 has-[:checked]:border-forest has-[:checked]:bg-lime">
              <input type="radio" name="samePaymentTiming" value={v} required className="sr-only" />{l}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-semibold">Does their offer come with strings — store credit, a new contract, a promo code?</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {[["NO", "No strings"], ["YES", "Yes"], ["NOT_SURE", "Not sure"]].map(([v, l]) => (
            <label key={v} className="tap flex items-center justify-center gap-2 rounded-xl border-2 border-forest/15 bg-white px-2 has-[:checked]:border-forest has-[:checked]:bg-lime">
              <input type="radio" name="hasConditions" value={v} required className="sr-only" />{l}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-semibold">How should we reply?</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[["EMAIL", "Email"], ["SMS", "Text"], ["PHONE", "Call"], ["NONE", "Don't"]].map(([v, l]) => (
            <button key={v} type="button" aria-pressed={method === v} onClick={() => setMethod(v)}
              className={`tap rounded-xl border-2 px-2 font-semibold ${method === v ? "border-forest bg-lime" : "border-forest/15 bg-white"}`}>{l}</button>
          ))}
        </div>
        <p className="mt-2 text-sm text-stone">We only use this to answer your challenge, and delete it after 90 days if you don&rsquo;t sell.</p>
      </fieldset>
      {method === "EMAIL" && <label className="block font-semibold">Email<input name="email" type="email" autoComplete="email" required className={field} /></label>}
      {(method === "SMS" || method === "PHONE") && <label className="block font-semibold">Phone<input name="phone" type="tel" inputMode="tel" autoComplete="tel" required className={field} /></label>}
      <label className="block font-semibold">Anything else? <span className="font-normal text-stone">(optional)</span>
        <textarea name="message" maxLength={1000} rows={3} className={field} />
      </label>
      <p className="text-sm text-stone">Screenshot upload is coming soon — a link works great in the meantime.</p>
      {error && <p role="alert" className="rounded-xl bg-sour/10 p-3 font-semibold text-sour">{error}</p>}
      <button disabled={busy} className="tap w-full rounded-full bg-forest py-4 text-lg font-extrabold text-lime disabled:opacity-60">{busy ? "Sending…" : "Send my challenge"}</button>
    </form>
  );
}
