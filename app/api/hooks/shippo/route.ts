import { json } from "@/lib/security";
import { isTrackingNumber, tokensMatch } from "@/lib/shipping/core";
import { applyTracking } from "@/lib/shipping/labels";
import { shippoWebhookToken } from "@/lib/shipping/shippo";

export const dynamic = "force-dynamic";

/**
 * Shippo's tracking webhook (paste the URL from Admin → Shipping into Shippo → Settings → Webhooks, event
 * "track_updated"). The ?token= proves it's Shippo calling; even so, the body is only used to learn *which*
 * label changed — the status itself is looked up from Shippo's API before anything moves.
 * A 5xx makes Shippo retry (up to twice); anything we deliberately ignore gets a 200 so it doesn't.
 */
export async function POST(req: Request) {
  const expected = shippoWebhookToken();
  if (!expected) return json({ error: "Shipping isn't connected" }, 503);
  if (!tokensMatch(new URL(req.url).searchParams.get("token"), expected)) return json({ error: "Not allowed" }, 401);

  const raw = await req.text();
  if (raw.length > 200_000) return json({ ok: true, ignored: "too large" });
  let body: { event?: unknown; data?: { tracking_number?: unknown } } = {};
  try { body = JSON.parse(raw); } catch { return json({ ok: true, ignored: "not JSON" }); }
  if (body.event !== "track_updated") return json({ ok: true, ignored: `event ${String(body.event).slice(0, 40)}` });
  const tn = body.data?.tracking_number;
  if (!isTrackingNumber(tn)) return json({ ok: true, ignored: "no tracking number" });

  try {
    const r = await applyTracking(tn.toUpperCase());
    return json({ ok: true, ...r });
  } catch (e) {
    console.error("[shippo webhook]", String(e).slice(0, 300));
    return json({ error: "Try again" }, 503);
  }
}
