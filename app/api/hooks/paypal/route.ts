import { json } from "@/lib/security";
import { handlePayPalEvent } from "@/lib/payments/payouts";
import { paypalWebhookConfigured, webhookIsGenuine } from "@/lib/payments/paypal";

export const dynamic = "force-dynamic";

/**
 * PayPal's webhook (add the URL from Admin → Payouts in the PayPal developer dashboard, with the
 * "Payouts item …" and "Payouts batch …" events). Every delivery is checked with PayPal's own
 * verify-webhook-signature API, and even then the body only says *which* payout changed: its status is re-read
 * from PayPal before anything is marked paid. A non-2xx answer makes PayPal retry (for up to 3 days).
 */
export async function POST(req: Request) {
  if (!paypalWebhookConfigured()) return json({ error: "Payouts aren't connected" }, 503);
  const raw = await req.text();
  if (raw.length > 200_000) return json({ ok: true, ignored: "too large" });
  let event: { event_type?: unknown; resource?: Record<string, unknown> };
  try { event = JSON.parse(raw); } catch { return json({ ok: true, ignored: "not JSON" }); }
  if (!event || typeof event !== "object") return json({ ok: true, ignored: "not an event" });

  let genuine = false;
  try {
    genuine = await webhookIsGenuine(req.headers, event);
  } catch (e) {
    console.error("[paypal webhook] verify", String(e).slice(0, 200));
    return json({ error: "Try again" }, 503);
  }
  if (!genuine) return json({ error: "Not allowed" }, 401);

  try {
    const r = await handlePayPalEvent(event);
    return r.ok ? json(r) : json({ error: "Couldn't reach PayPal, try again" }, 503);
  } catch (e) {
    console.error("[paypal webhook]", String(e).slice(0, 300));
    return json({ error: "Try again" }, 503);
  }
}
