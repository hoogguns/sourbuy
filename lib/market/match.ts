/**
 * Works out which phone in our catalog a row from a price source means.
 *
 * The trap is near-names: "iPhone 14" must not swallow "iPhone 14 Pro Max", and "Galaxy S24" must not
 * swallow "Galaxy S24+". So names are compared as whole words, longest first, and a match is refused
 * when the next word would turn it into a different model (Pro, Max, Plus, Ultra, FE…).
 */
import type { RawRow } from "./parse";

export interface CatalogEntry {
  modelId: string;
  name: string;
  slug: string;
  storages: { id: string; gb: number }[];
}

export interface MatchedPrice {
  modelId: string;
  storageId: string;
  gb: number;
  priceCents: number;
  /** how many source rows went into this price (their median is used) */
  rows: number;
}

export interface MatchReport {
  matched: MatchedPrice[];
  rowsRead: number;
  rowsUsed: number;
  unmatched: string[];
}

const DROP = new Set(["apple", "samsung", "galaxy", "smartphone", "phone", "cell", "unlocked", "5g", "the", "new", "used", "refurbished", "renewed"]);
const VARIANT = new Set(["pro", "max", "plus", "mini", "ultra", "fe", "edge", "e", "air", "duo", "lite", "slim", "fold", "flip", "se", "xl"]);

export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/\+/g, " plus ")
    .replace(/\(([^)]*)\)/g, " $1 ")
    .replace(/(\d+)\s*(gb|tb)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t && !DROP.has(t));
}

/** Every name a model might go by: its display name and its slug, as word lists. */
function aliases(e: CatalogEntry): string[][] {
  const forms = [e.name, e.slug.replace(/-/g, " ")];
  // "iPhone SE (3rd generation)" is also written "iPhone SE 3".
  const gen = /\((\d+)(?:st|nd|rd|th) generation\)/i.exec(e.name);
  if (gen) forms.push(e.name.replace(/\(.*\)/, gen[1]));
  const seen = new Set<string>();
  return forms.map(tokens).filter((t) => t.length && !seen.has(t.join(" ")) && seen.add(t.join(" ")));
}

export function buildMatcher(catalog: CatalogEntry[]) {
  const table = catalog
    .flatMap((e) => aliases(e).map((a) => ({ e, a })))
    .sort((x, y) => y.a.length - x.a.length);
  return (text: string): CatalogEntry | null => {
    const t = tokens(text);
    for (const { e, a } of table) {
      for (let i = 0; i + a.length <= t.length; i++) {
        if (a.every((w, j) => t[i + j] === w)) {
          const next = t[i + a.length];
          if (next && VARIANT.has(next)) continue;
          return e;
        }
      }
    }
    return null;
  };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

/**
 * Match rows to model + storage and reduce duplicates (one row per condition or carrier, say) to
 * their median. `filter`, when set, keeps only rows whose text contains it (e.g. "Unlocked").
 */
export function matchRows(rows: RawRow[], catalog: CatalogEntry[], filter?: string | null): MatchReport {
  const match = buildMatcher(catalog);
  const f = filter?.trim().toLowerCase() || null;
  const buckets = new Map<string, { e: CatalogEntry; s: { id: string; gb: number }; prices: number[] }>();
  const unmatched: string[] = [];
  let used = 0;
  for (const r of rows) {
    if (f && !r.text.toLowerCase().includes(f)) continue;
    const e = match(r.text);
    const gb = r.storageGb;
    const s = e && gb !== null ? e.storages.find((x) => x.gb === gb) : undefined;
    if (!e || !s) {
      if (unmatched.length < 25) unmatched.push(`${r.text}${gb ? ` · ${gb >= 1024 ? gb / 1024 + "TB" : gb + "GB"}` : " · no storage size"}`);
      continue;
    }
    used++;
    const key = `${e.modelId}:${s.id}`;
    const b = buckets.get(key) ?? { e, s, prices: [] };
    b.prices.push(r.priceCents);
    buckets.set(key, b);
  }
  const matched = [...buckets.values()].map((b) => ({
    modelId: b.e.modelId, storageId: b.s.id, gb: b.s.gb, priceCents: Math.round(median(b.prices) / 100) * 100, rows: b.prices.length,
  }));
  return { matched, rowsRead: rows.length, rowsUsed: used, unmatched };
}

/** Brandon's offset for a source: a percentage, then a fixed dollar amount. Whole dollars, never below $1. */
export function applyOffset(priceCents: number, adjustPct: number, adjustCents: number): number {
  return Math.max(100, Math.round((priceCents * (1 + adjustPct) + adjustCents) / 100) * 100);
}
