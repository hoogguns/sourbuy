/**
 * Shipping rules with no I/O, shared by the server code, the unit tests and the end-to-end tests.
 *
 * Buyback labels are USPS *pay-on-use return* labels bought through Shippo: the customer prints one, and we're
 * only charged if USPS actually scans it. An unused label costs nothing, so there's nothing to refund.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { US_STATES } from "./states";

export { US_STATES };

export interface ShipAddress {
  name: string;
  company?: string;
  street1: string;
  street2?: string;
  city: string;
  state: string;
  zip: string;
  phone?: string;
  email?: string;
}

export interface Parcel { length: number; width: number; height: number; weight: number }

/** A phone in a small padded box, with room to spare. Editable on /admin/shipping. */
export const DEFAULT_PARCEL: Parcel = { length: 8, width: 6, height: 3, weight: 1 };

/** Shippo's address shape. Everything we ship is domestic. */
export function toShippoAddress(a: ShipAddress) {
  return {
    name: a.name, company: a.company || undefined, street1: a.street1, street2: a.street2 || undefined,
    city: a.city, state: a.state, zip: a.zip, country: "US", phone: a.phone || undefined, email: a.email || undefined,
  };
}

export function isCompleteAddress(a: Partial<ShipAddress> | null | undefined): a is ShipAddress {
  return !!a && !!a.name?.trim() && !!a.street1?.trim() && !!a.city?.trim() && (US_STATES as readonly string[]).includes(a.state ?? "") && /^\d{5}(-\d{4})?$/.test(a.zip ?? "");
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Shippo won't issue a label unless our side of it carries an email. Use the one saved with the receiving
 * address, or else the owner-alert email (admin_email). Null when neither is a real address.
 */
export function withLabelEmail(us: ShipAddress, fallback: unknown): ShipAddress | null {
  const own = us.email?.trim() ?? "";
  if (EMAIL.test(own)) return { ...us, email: own };
  const alt = typeof fallback === "string" ? fallback.trim() : "";
  return EMAIL.test(alt) ? { ...us, email: alt } : null;
}

export interface Rate { object_id: string; amount: string; currency: string; provider: string; servicelevel?: { token?: string; name?: string } }

/** The cheapest USPS rate (in practice USPS Ground Advantage for a 1 lb box). Never anything but USD USPS. */
export function pickRate(rates: Rate[]): Rate | null {
  const usps = rates.filter((r) => /usps/i.test(r.provider) && r.currency === "USD" && Number.isFinite(Number(r.amount)));
  usps.sort((a, b) => Number(a.amount) - Number(b.amount) || (a.servicelevel?.token === "usps_ground_advantage" ? -1 : 1));
  return usps[0] ?? null;
}

/**
 * The webhook URL carries a token derived from the Shippo API token, so there's no extra secret to manage:
 * rotate the API token and the webhook token rotates with it (paste the new URL into Shippo).
 */
export function webhookToken(apiToken: string): string {
  return createHmac("sha256", apiToken).update("sourbuy-shippo-webhook-v1").digest("hex").slice(0, 40);
}

export function tokensMatch(given: string | null | undefined, expected: string): boolean {
  if (!given || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export type TrackingStatus = "PRE_TRANSIT" | "TRANSIT" | "DELIVERED" | "RETURNED" | "FAILURE" | "UNKNOWN";
export const TRACKING_STATUSES: TrackingStatus[] = ["PRE_TRANSIT", "TRANSIT", "DELIVERED", "RETURNED", "FAILURE", "UNKNOWN"];

/** Labels that are still usable (one per buyback at a time). */
export const LIVE_LABEL_STATUSES = ["CREATED", "PRE_TRANSIT", "TRANSIT", "DELIVERED", "RETURNED", "FAILURE"];

const RANK: Record<string, number> = { CREATED: 0, PRE_TRANSIT: 1, TRANSIT: 2, DELIVERED: 3 };

/** A label's status only moves forward (a late or replayed scan can't drag it back). RETURNED/FAILURE always count. */
export function labelStatusAdvances(current: string, next: TrackingStatus): boolean {
  if (next === "UNKNOWN" || current === next) return false;
  if (next === "RETURNED" || next === "FAILURE") return true;
  if (!(current in RANK)) return next === "DELIVERED" && current !== "DELIVERED"; // after a USPS problem, delivery still wins
  return RANK[next] > RANK[current];
}

/**
 * What a USPS scan does to the buyback. Only ever moves forward, and only from the early mail-in steps, so a
 * late or replayed scan can't undo anything the admin did by hand.
 */
export function nextBuybackStatus(current: string, tracking: TrackingStatus): string | null {
  if (tracking === "TRANSIT" && ["QUOTE_ACCEPTED", "AWAITING_SHIPMENT"].includes(current)) return "SHIPMENT_IN_TRANSIT";
  if (tracking === "DELIVERED" && ["QUOTE_ACCEPTED", "AWAITING_SHIPMENT", "SHIPMENT_IN_TRANSIT"].includes(current)) return "DEVICE_RECEIVED";
  return null;
}

export const TRACKING_NOTE: Record<string, string> = {
  SHIPMENT_IN_TRANSIT: "USPS has your phone and it's on its way to us.",
  DEVICE_RECEIVED: "USPS delivered your phone to us. We'll inspect it next and let you know the final price.",
};

export const uspsTrackingUrl = (tn: string) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(tn)}`;

/** Tracking numbers we accept from a webhook before looking them up (USPS: 20–34 digits, others alphanumeric). */
export const isTrackingNumber = (s: unknown): s is string => typeof s === "string" && /^[A-Z0-9]{8,40}$/i.test(s);
