/**
 * "Fresh offers" on the home page: the latest instant quotes, as receipts. Pure helpers, unit-tested.
 *
 * What the public sees is decided here and nowhere else (PublicOffer): the device, its condition and damage,
 * battery, carrier and lock, the mail-in offer, and a rough age. Never anything about the person who asked:
 * no ZIP code, no paid-off status, no quote number or link, no exact time, and not whether they sold to us.
 */

/** A quote has to be this old before it shows, so nobody watches their own quote pop up a second later. */
export const FEED_DELAY_MINUTES = 10;
/** Older quotes drop off. */
export const FEED_MAX_AGE_DAYS = 30;
/** How many receipts roll at most. */
export const FEED_LIMIT = 12;
/** Fewer real quotes than this and the section stays hidden: it's never padded out. */
export const MIN_FEED = 3;

/** One row as the API reads it from app.quotes (defect names already joined from app.defect_types). */
export interface FeedRow {
  created_at: Date;
  model: string | null;
  storage_gb: number | null;
  color: string | null;
  condition: string | null;
  battery: string | null;
  lock_status: string | null;
  original_carrier: string | null;
  defects: string[] | null;
  offer_cents: number | null;
}

export interface PublicOffer {
  model: string;
  storage: string;
  color: string;
  condition: string;
  battery: string | null;
  carrier: string | null;
  damage: string[];
  offerCents: number;
  ago: string;
}

const CONDITION: Record<string, string> = { EXCELLENT: "Excellent", GREAT: "Great", GOOD: "Good", FAIR: "Fair" };
const BATTERY: Record<string, string> = {
  BELOW_85: "Battery under 85%", "85_89": "Battery 85–89%", "90_93": "Battery 90–93%",
  "94_95": "Battery 94–95%", "96_99": "Battery 96–99%", "100": "Battery 100%",
};
const CARRIER: Record<string, string> = { ATT: "AT&T", VERIZON: "Verizon", TMOBILE: "T-Mobile", USCELLULAR: "US Cellular", OTHER: "Other carrier" };

export const storageLabel = (gb: number) => (gb >= 1024 ? `${gb / 1024}TB` : `${gb}GB`);

/** "Bought unlocked", "Verizon, unlocked", "AT&T, locked". Wi-Fi-only tablets have no carrier to speak of. */
export function carrierLabel(original: string | null, lock: string | null, model: string): string | null {
  if (/Wi-Fi$/.test(model)) return null;
  if (original === "UNLOCKED") return "Bought unlocked";
  const lockWord = lock === "UNLOCKED" ? "unlocked" : lock === "LOCKED" ? "locked" : null;
  const name = original ? CARRIER[original] : undefined;
  if (!name) return lockWord === "unlocked" ? "Unlocked" : lockWord === "locked" ? "Carrier locked" : null;
  return lockWord ? `${name}, ${lockWord}` : name;
}

/** Rough on purpose: an exact time would be one more thing that could point at a person. */
export function agoLabel(created: Date, now: Date): string {
  const minutes = Math.max(0, (now.getTime() - created.getTime()) / 60_000);
  if (minutes < 60) return "In the last hour";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

export function toPublic(r: FeedRow, now: Date): PublicOffer | null {
  if (!r.model || !r.storage_gb || !r.color || !r.offer_cents || r.offer_cents <= 0) return null;
  return {
    model: r.model,
    storage: storageLabel(r.storage_gb),
    color: r.color,
    condition: CONDITION[r.condition ?? ""] ?? "Not graded",
    battery: BATTERY[r.battery ?? ""] ?? null,
    carrier: carrierLabel(r.original_carrier, r.lock_status, r.model),
    damage: [...(r.defects ?? [])],
    offerCents: r.offer_cents,
    ago: agoLabel(r.created_at, now),
  };
}

/** Newest first, one receipt per identical quote (someone asking twice shouldn't show twice), at most FEED_LIMIT. */
export function buildFeed(rows: FeedRow[], now: Date, limit = FEED_LIMIT): PublicOffer[] {
  const seen = new Set<string>();
  const out: PublicOffer[] = [];
  for (const r of [...rows].sort((a, b) => b.created_at.getTime() - a.created_at.getTime())) {
    const o = toPublic(r, now);
    if (!o) continue;
    const { ago: _ago, ...same } = o;
    const key = JSON.stringify(same);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(o);
    if (out.length >= limit) break;
  }
  return out;
}
