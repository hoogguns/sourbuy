import "server-only";
import { pickRate, toShippoAddress, webhookToken, type Parcel, type Rate, type ShipAddress, type TrackingStatus, TRACKING_STATUSES } from "./core";

/**
 * Shippo's REST API, with plain fetch (no SDK). SHIPPO_API_TOKEN switches it on: shippo_test_… makes test labels
 * that USPS never sees, shippo_live_… makes real ones. SHIPPO_API_BASE exists only so tests can point it at a fake.
 */
export class ShippingError extends Error {}

const token = () => process.env.SHIPPO_API_TOKEN ?? "";
const base = () => (process.env.SHIPPO_API_BASE || "https://api.goshippo.com").replace(/\/+$/, "");

export const shippoConfigured = () => /^shippo_(test|live)_[A-Za-z0-9]+$/.test(token());
export const shippoMode = (): "live" | "test" | null => (!shippoConfigured() ? null : token().startsWith("shippo_live_") ? "live" : "test");
export const shippoWebhookToken = () => (shippoConfigured() ? webhookToken(token()) : null);

async function call<T>(method: "GET" | "POST", path: string, body?: unknown, timeoutMs = 15000): Promise<T> {
  if (!shippoConfigured()) throw new ShippingError("Shipping isn't connected yet (no Shippo API token on the server).");
  let r: Response;
  try {
    r = await fetch(`${base()}${path}`, {
      method,
      headers: { authorization: `ShippoToken ${token()}`, "content-type": "application/json", accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (e) {
    throw new ShippingError(`Couldn't reach Shippo (${String(e).slice(0, 80)}).`);
  }
  const data = (await r.json().catch(() => ({}))) as T & { detail?: string };
  if (!r.ok) throw new ShippingError(`Shippo said ${r.status}: ${JSON.stringify(data).slice(0, 200)}`);
  return data;
}

interface ShippoMessage { text?: string; code?: string }
interface Shipment { object_id: string; status?: string; rates: Rate[]; messages?: ShippoMessage[] }
interface Transaction { object_id: string; status: string; tracking_number?: string; tracking_url_provider?: string; label_url?: string; messages?: ShippoMessage[] }

export interface BoughtLabel { providerRef: string; trackingNumber: string; labelUrl: string; rateCents: number; service: string }

const msgs = (m?: ShippoMessage[]) => (m ?? []).map((x) => x.text).filter(Boolean).join(" ").slice(0, 300);

/**
 * A USPS pay-on-use return label: from the customer to us, charged only if USPS scans it.
 * Shippo wants the *outbound* direction (us → customer) plus is_return; it swaps the addresses itself.
 */
export async function buyReturnLabel(o: { us: ShipAddress; customer: ShipAddress; parcel: Parcel; ref: string }): Promise<BoughtLabel> {
  const shipment = await call<Shipment>("POST", "/shipments/", {
    address_from: toShippoAddress(o.us),
    address_to: toShippoAddress(o.customer),
    parcels: [{ ...o.parcel, distance_unit: "in", mass_unit: "lb" }],
    extra: { is_return: true },
    metadata: o.ref,
    async: false,
  });
  const rate = pickRate(shipment.rates ?? []);
  if (!rate) throw new ShippingError(`No USPS rate came back. ${msgs(shipment.messages) || "Check both addresses."}`);
  const tx = await call<Transaction>("POST", "/transactions/", { rate: rate.object_id, label_file_type: "PDF_4x6", metadata: o.ref, async: false });
  if (tx.status !== "SUCCESS" || !tx.tracking_number || !tx.label_url)
    throw new ShippingError(`USPS didn't issue the label. ${msgs(tx.messages) || tx.status}`);
  return {
    providerRef: tx.object_id,
    trackingNumber: tx.tracking_number,
    labelUrl: tx.label_url,
    rateCents: Math.round(Number(rate.amount) * 100),
    service: rate.servicelevel?.name ? `USPS ${rate.servicelevel.name.replace(/^USPS\s+/i, "")}` : "USPS",
  };
}

/** Ask for an ordinary (not pay-on-use) label's money back. Shippo processes it within about 14 business days. */
export async function requestRefund(providerRef: string): Promise<string> {
  const r = await call<{ status?: string }>("POST", "/refunds/", { transaction: providerRef, async: false });
  return r.status ?? "QUEUED";
}

/**
 * The authoritative tracking status, straight from Shippo. Webhook bodies aren't signed, so we never act on what a
 * webhook *says* — only on what this returns. Short timeout: Shippo waits 3 seconds for the webhook's reply.
 */
export async function trackingStatus(trackingNumber: string): Promise<TrackingStatus> {
  const r = await call<{ tracking_status?: { status?: string } }>("GET", `/tracks/usps/${encodeURIComponent(trackingNumber)}`, undefined, 2500);
  const s = r.tracking_status?.status as TrackingStatus | undefined;
  return s && TRACKING_STATUSES.includes(s) ? s : "UNKNOWN";
}
