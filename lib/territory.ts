/**
 * Same-day eligibility. A ZIP qualifies only if an admin-approved, enabled
 * territory explicitly lists it — never by distance or "it's between Logan and Provo".
 */
export interface TerritoryZip {
  zip: string;
  city: string;
}
export interface Territory {
  id: string;
  name: string;
  enabled: boolean;
  bookingOpen: boolean;
  zips: TerritoryZip[];
}

export type Eligibility =
  | { valid: false; reason: "INVALID_ZIP" }
  | { valid: true; zip: string; sameDayEligible: false }
  | { valid: true; zip: string; sameDayEligible: true; territoryId: string; territoryName: string; city: string; bookingOpen: boolean };

/** Accepts "84401" or "84401-1234"; returns the 5-digit ZIP or null. */
export function normalizeZip(raw: string): string | null {
  const m = /^\s*(\d{5})(?:-\d{4})?\s*$/.exec(raw ?? "");
  if (!m) return null;
  if (m[1] === "00000") return null;
  return m[1];
}

export function checkEligibility(rawZip: string, territories: Territory[]): Eligibility {
  const zip = normalizeZip(rawZip);
  if (!zip) return { valid: false, reason: "INVALID_ZIP" };
  for (const t of territories) {
    if (!t.enabled) continue;
    const hit = t.zips.find((z) => z.zip === zip);
    if (hit) return { valid: true, zip, sameDayEligible: true, territoryId: t.id, territoryName: t.name, city: hit.city, bookingOpen: t.bookingOpen };
  }
  return { valid: true, zip, sameDayEligible: false };
}
