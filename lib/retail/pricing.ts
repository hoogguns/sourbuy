/**
 * Retail list price = market price rounded to the nearest whole-dollar amount
 * ending in 9. Exact ties (prices ending in 4) round DOWN.
 *   $143 → $139   $446 → $449   $144 → $139   $149 → $149
 * Mirrored in SQL by app.round_to_x9() — tests keep them in lockstep.
 */
export function roundToX9Cents(cents: number): number {
  const d = Math.round(cents / 100);
  const down = d - (((d - 9) % 10) + 10) % 10; // largest $X9 ≤ d
  const up = down + 10;
  const pick = d - down <= up - d ? down : up;
  return Math.max(9, pick) * 100;
}

export type RetailCondition = "EXCELLENT" | "GREAT" | "GOOD" | "FAIR";

/**
 * Price an individual phone: its own override wins, then a condition-specific
 * list price, then the model+storage list price. null = not for sale (hidden).
 */
export function resolveItemPrice(
  item: { priceOverrideCents: number | null; condition: RetailCondition },
  list: { condition: RetailCondition | null; priceCents: number }[]
): number | null {
  if (item.priceOverrideCents !== null) return item.priceOverrideCents;
  return list.find((l) => l.condition === item.condition)?.priceCents ?? list.find((l) => l.condition === null)?.priceCents ?? null;
}

/**
 * Where a list price came from. SWAPPA_X9 = "Refresh from market"; MARKET_X9 = made automatically when a phone
 * we bought was stocked and its model had no price yet (migration 0008). Both follow the market, so
 * "Refresh from market" keeps them up to date; MANUAL and CSV prices are only replaced when asked.
 */
export const MARKET_SOURCES = ["SWAPPA_X9", "MARKET_X9"];

export function listSourceLabel(source: string | null): string {
  if (source === "SWAPPA_X9") return "market ×$X9";
  if (source === "MARKET_X9") return "market ×$X9 (auto, from a buyback)";
  if (source === "CSV") return "spreadsheet";
  if (source === "MANUAL") return "set by hand";
  return source?.toLowerCase() ?? "";
}

/** Inventory rows the database stocked from a buyback (actor of the audit rows, and the note's opening words). */
export const AUTO_STOCK_ACTOR = "system:auto-stock";
