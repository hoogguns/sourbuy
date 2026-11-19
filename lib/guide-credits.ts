/**
 * The "credits" roll of recent Selling Tech Guides (components/GuideCredits.tsx): the newest few published posts
 * except the very newest (the home page strip already shows that one), drifting up a small dark panel.
 *
 * Pure functions only (no DOM, no fetch), so they're unit-tested in tests/guide-credits.test.ts.
 */
import { GUIDES_PATH, guidePath, htmlToText, teaserFrom } from "./guides";

/** One more post than we show, because the newest is skipped. WordPress only returns published posts. */
export const CREDITS_POSTS_URL = `${GUIDES_PATH}?rest_route=/wp/v2/posts&per_page=8&_fields=id,link,title,excerpt,categories,date`;
export const CREDITS_MAX = 7;
/** Fewer than this and the roll isn't worth showing (it would just be one card going round). */
export const CREDITS_MIN = 2;

export interface Credit {
  id: number;
  href: string;
  title: string;
  date: string; // "November 9, 2026"
  /** The excerpt, split so the heart of its first sentence can wear a highlighter. */
  lead: string;
  mark: string;
  rest: string;
  category: string | null;
}

const DATE = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Denver" });

/** WordPress's local post date ("2026-11-09T08:30:00") to "November 9, 2026". Anything odd gives "". */
export function creditDate(raw: unknown): string {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw)) return "";
  // WordPress's `date` is already the site's local time; read it as noon UTC on that day so no timezone moves it.
  const d = new Date(`${raw.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? "" : DATE.format(d);
}

/**
 * Highlight the heart of the first sentence: everything after its first three words, like someone ran a
 * highlighter over the point. Short or odd excerpts get no highlight at all.
 */
export function highlightParts(text: string): { lead: string; mark: string; rest: string } {
  const m = text.match(/^(.{20,160}?[.!?])(?=\s|$)/);
  if (!m) return { lead: text, mark: "", rest: "" };
  const first = m[1];
  const words = first.split(" ");
  if (words.length < 6) return { lead: text, mark: "", rest: "" };
  const lead = words.slice(0, 3).join(" ");
  return { lead: `${lead} `, mark: first.slice(lead.length + 1), rest: text.slice(first.length) };
}

/** Raw WordPress posts (+ categories) to credits: newest skipped, at most CREDITS_MAX, malformed posts dropped. */
export function parseCredits(posts: unknown, categories: unknown, origin: string): Credit[] {
  if (!Array.isArray(posts)) return [];
  const names = new Map<number, string>();
  if (Array.isArray(categories))
    for (const c of categories as { id?: unknown; name?: unknown }[])
      if (c && typeof c.id === "number" && typeof c.name === "string") names.set(c.id, htmlToText(c.name));
  const all: (Credit & { sortKey: string })[] = [];
  for (const p of posts as { id?: unknown; link?: unknown; date?: unknown; title?: { rendered?: unknown }; excerpt?: { rendered?: unknown }; categories?: unknown }[]) {
    if (!p || typeof p !== "object" || typeof p.id !== "number") continue;
    const href = guidePath(p.link, origin);
    const title = typeof p.title?.rendered === "string" ? htmlToText(p.title.rendered) : "";
    if (!href || !title) continue;
    const teaser = typeof p.excerpt?.rendered === "string" ? teaserFrom(p.excerpt.rendered, 170) : "";
    const ids = Array.isArray(p.categories) ? p.categories.filter((n): n is number => typeof n === "number") : [];
    all.push({
      id: p.id, href, title, date: creditDate(p.date), ...highlightParts(teaser),
      category: ids.map((id) => names.get(id)).find((n) => n && n !== "Uncategorized") ?? null,
      sortKey: typeof p.date === "string" ? p.date : "",
    });
  }
  // WordPress sends newest first already; sort anyway so "skip the newest" can't skip the wrong one.
  all.sort((a, b) => (a.sortKey < b.sortKey ? 1 : a.sortKey > b.sortKey ? -1 : b.id - a.id));
  return all.slice(1, 1 + CREDITS_MAX).map(({ sortKey: _ignored, ...c }) => c);
}

/** A small seeded shuffle, so each visit gets its own order but tests can pin one. */
export function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = list.slice();
  let s = Math.floor(Math.abs(seed) * 233280) % 233280;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Same page, same side and height, every visit; different pages land in different spots. */
export function placementFor(path: string): { side: "left" | "right"; spot: "high" | "low" } {
  let h = 2166136261;
  for (let i = 0; i < path.length; i++) h = Math.imul(h ^ path.charCodeAt(i), 16777619) >>> 0;
  return { side: h & 1 ? "right" : "left", spot: h & 2 ? "high" : "low" };
}

/** The footer roll stays off pages where people are in the middle of something. */
const QUIET = [/^\/$/, /^\/quote(\/|$)/, /^\/track(\/|$)/, /^\/admin(\/|$)/, /^\/account(\/|$)/, /^\/login(\/|$)/, /^\/auth(\/|$)/, /^\/helper(\/|$)/, /^\/store-internal(\/|$)/];
export const showCreditsOn = (path: string) => !QUIET.some((r) => r.test(path));

/** Card tilts: never the same twice in a row, never enough to look like an accident. */
export const TILTS = [-2.2, 1.6, -0.9, 2.4, -1.6, 0.8, -2.6];
