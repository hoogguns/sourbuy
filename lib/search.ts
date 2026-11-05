export interface SearchableModel {
  slug: string;
  name: string;
  storage: number[];
  /** "apple" or "samsung"; lets people type the brand ("samsung s24") */
  manufacturer?: string;
}

const BRANDS: Record<string, string> = { apple: "Apple", samsung: "Samsung" };

/**
 * The maker's name for display: "Apple" + "iPhone 16", "Samsung" + "Galaxy S24". Model names never include it,
 * so anything that shows a full device name must use this rather than assume Apple.
 */
export const brandName = (manufacturer?: string) =>
  BRANDS[manufacturer ?? "apple"] ?? (manufacturer ? manufacturer[0].toUpperCase() + manufacturer.slice(1) : "Apple");

const norm = (s: string) =>
  s.toLowerCase().replace(/\+/g, " plus ").replace(/\(([^)]*)\)/g, " $1 ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * Typeahead matching for model names. Two ways to match, either is enough:
 *  - every typed word is the start of some word in "apple iphone 16 pro max"  ("16 p", "pro max 15")
 *  - the typed text without spaces appears inside the name without spaces    ("16pro", "iphone16e")
 * Shorter names rank first so "16 pro" lists the Pro before the Pro Max. "S24+" is read as "S24 plus",
 * so it finds the S24+ and not the plain S24.
 */
export function matchModels<T extends SearchableModel>(models: T[], query: string): T[] {
  const q = norm(query).replace(/^apple ?/, "");
  if (!q) return [];
  const tokens = q.split(" ");
  const compactQ = q.replace(/ /g, "");
  const scored: { m: T; score: number; i: number }[] = [];
  models.forEach((m, i) => {
    const name = norm(`${brandName(m.manufacturer)} ${m.name}`);
    const words = name.split(" ");
    const byWords = tokens.every((t) => words.some((w) => w.startsWith(t)));
    const compactName = name.replace(/ /g, "");
    const byCompact = compactQ.length >= 2 && compactName.includes(compactQ);
    if (!byWords && !byCompact) return;
    // Prefer names where the typed words cover more of the name, then shorter names, then catalog order.
    const exactWords = tokens.filter((t) => words.includes(t)).length;
    scored.push({ m, score: words.length * 10 - exactWords * 3, i });
  });
  return scored.sort((a, b) => a.score - b.score || a.i - b.i).map((s) => s.m);
}
