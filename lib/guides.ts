/**
 * The Selling Tech Guides feed for the home page strip. WordPress (beside this app, under /selling-tech-guides/)
 * publishes its posts through its REST API; this turns that raw JSON into plain, safe display data.
 *
 * Everything here is pure (no DOM, no fetch) so it's unit-tested in tests/guides.test.ts.
 */

export const GUIDES_PATH = "/selling-tech-guides/";

/**
 * `?rest_route=` works whatever WordPress's permalink setting is (the /wp-json/ form needs pretty permalinks).
 * WordPress only returns published posts to visitors, so drafts never show up here.
 */
export const GUIDES_POSTS_URL = `${GUIDES_PATH}?rest_route=/wp/v2/posts&per_page=8&_fields=id,link,title,excerpt,categories`;
export const GUIDES_CATEGORIES_URL = `${GUIDES_PATH}?rest_route=/wp/v2/categories&per_page=100&_fields=id,name`;

export interface Guide {
  id: number;
  /** Same-origin path, always under /selling-tech-guides/ */
  href: string;
  title: string;
  teaser: string;
  category: string | null;
}

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", rsquo: "’", lsquo: "‘",
  ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", trade: "™", reg: "®", copy: "©",
};

/** WordPress HTML (titles and excerpts come "rendered") to plain text. Never rendered as HTML on our side. */
export function htmlToText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => safeChar(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, name: string) => NAMED[name.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

function safeChar(code: number): string {
  return Number.isInteger(code) && code > 31 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : "";
}

/** A short teaser: WordPress's "[…]" and "Continue reading" tails removed, cut at a word boundary. */
export function teaserFrom(excerptHtml: string, max = 150): string {
  const text = htmlToText(excerptHtml)
    .replace(/\s*(\[…\]|\[\.\.\.\]|…)\s*$/u, "")
    .replace(/\s*Continue reading.*$/i, "")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : text.slice(0, max)).replace(/[\s,.;:–—-]+$/u, "")}…`;
}

/**
 * Only links to our own Guides pages survive, turned into a same-origin path. A post whose link points anywhere
 * else (a misconfigured site URL, a tampered feed) is left out rather than linked.
 */
export function guidePath(link: unknown, origin: string): string | null {
  if (typeof link !== "string" || !link) return null;
  let url: URL;
  let here: URL;
  try {
    url = new URL(link, origin);
    here = new URL(origin);
  } catch {
    return null;
  }
  const ours = url.host === here.host || url.host === "sourbuy.com" || url.host === "www.sourbuy.com";
  if (!ours || !/^https?:$/.test(url.protocol) || !url.pathname.startsWith(GUIDES_PATH) || url.pathname === GUIDES_PATH && !url.search) return null;
  return url.pathname + url.search;
}

/** Raw WordPress posts (+ categories) to display-ready guides. Anything malformed is skipped, never thrown. */
export function parseGuides(posts: unknown, categories: unknown, origin: string): Guide[] {
  if (!Array.isArray(posts)) return [];
  const names = new Map<number, string>();
  if (Array.isArray(categories)) {
    for (const c of categories) {
      if (c && typeof c === "object" && typeof (c as { id?: unknown }).id === "number" && typeof (c as { name?: unknown }).name === "string") {
        names.set((c as { id: number }).id, htmlToText((c as { name: string }).name));
      }
    }
  }
  const out: Guide[] = [];
  for (const p of posts) {
    if (!p || typeof p !== "object") continue;
    const post = p as { id?: unknown; link?: unknown; title?: { rendered?: unknown }; excerpt?: { rendered?: unknown }; categories?: unknown };
    const href = guidePath(post.link, origin);
    const title = typeof post.title?.rendered === "string" ? htmlToText(post.title.rendered) : "";
    if (typeof post.id !== "number" || !href || !title) continue;
    const catIds = Array.isArray(post.categories) ? post.categories.filter((n): n is number => typeof n === "number") : [];
    const category = catIds.map((id) => names.get(id)).find((n) => n && n !== "Uncategorized") ?? null;
    out.push({
      id: post.id,
      href,
      title,
      teaser: typeof post.excerpt?.rendered === "string" ? teaserFrom(post.excerpt.rendered) : "",
      category,
    });
  }
  return out;
}
