/**
 * The small grey line under "Market resale value" on a quote.
 *
 * Customers see "Market data, Nov 3, 2026": no source name, no time, and the date is the day the
 * value last changed. Quotes are frozen records, so older ones still carry the label they were
 * issued with ("Swappa market data, 2026-11-03"); displayDetail() rewrites those at display time
 * instead of touching the stored snapshot.
 */
export type MarketOrigin = "MANUAL" | "FEED" | "FORMULA" | "LEGACY";

const TZ = "America/Denver";

export function formatMarketDate(d: Date | string): string {
  const date = typeof d === "string" ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00Z` : d) : d;
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: TZ });
}

/** The label frozen into new quotes. A formula value is an estimate, and says so. */
export function marketLabel(origin: MarketOrigin, changedOn: Date | string | null): string {
  const head = origin === "FORMULA" ? "Market estimate" : "Market data";
  const when = changedOn ? formatMarketDate(changedOn) : "";
  return when ? `${head}, ${when}` : head;
}

/** Normalise any stored label for display (old snapshots name the source and use ISO dates). */
export function displayDetail(detail: string | undefined | null): string | undefined {
  if (!detail) return undefined;
  const legacy = /^.*?\bmarket (data|estimate),\s*(\d{4}-\d{2}-\d{2})(?:[T ][\d:.]+Z?)?\s*$/i.exec(detail);
  if (legacy) return `Market ${legacy[1].toLowerCase()}, ${formatMarketDate(legacy[2])}`;
  if (detail === "Admin-set value") return "Market data";
  return detail;
}
