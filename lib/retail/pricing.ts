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
