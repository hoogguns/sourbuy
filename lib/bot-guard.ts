/**
 * Bot guard: decides, for every page and API request, whether to serve it, slow the caller down, or refuse.
 *
 *  - Real search engines (Google, Bing, Apple) are never slowed down. A crawler is "real" only when its IP
 *    passes the check Google and Bing publish: the IP's reverse-DNS name is on their domain AND that name
 *    resolves back to the same IP. Anyone can type "Googlebot" into a user agent; nobody else can fake both
 *    DNS directions. A claimed crawler that fails the check is refused outright.
 *  - Everyone else gets a token bucket per IP: a generous burst (a person clicking around never notices),
 *    then a steady rate. A script hammering the site runs dry within minutes and gets 429 + Retry-After.
 *  - Our APIs refuse obvious scripting tools (curl, python-requests, Scrapy, …) — browsers never send those.
 *
 * Quote creation has its own, much tighter, database-backed caps (app/api/quote/route.ts); this layer is the
 * cheap first line that stops floods before they touch the database.
 *
 * Everything lives in memory: one Lightsail process, zero cost, and a restart simply resets the counters.
 * No Next.js imports, so the rules are unit-tested directly (tests/bot-guard.test.ts).
 */
import { promises as dns } from "node:dns";

// ---------------------------------------------------------------------------------------------------------
// Token buckets

interface Bucket { tokens: number; at: number; refusing: boolean }

export interface Take {
  ok: boolean;
  /** seconds until the next request would be allowed (0 when ok) */
  retryAfter: number;
  /** true on the first refusal of a run, so logs get one line per flood instead of thousands */
  firstRefusal: boolean;
}

export class TokenBuckets {
  private readonly buckets = new Map<string, Bucket>();
  constructor(readonly capacity: number, readonly perSecond: number, private readonly maxKeys = 50_000) {}

  take(key: string, now: number): Take {
    let b = this.buckets.get(key);
    if (!b) {
      if (this.buckets.size >= this.maxKeys) this.prune(now);
      b = { tokens: this.capacity, at: now, refusing: false };
      this.buckets.set(key, b);
    } else {
      b.tokens = Math.min(this.capacity, b.tokens + (Math.max(0, now - b.at) / 1000) * this.perSecond);
      b.at = now;
    }
    if (b.tokens >= 1) {
      b.tokens -= 1;
      b.refusing = false;
      return { ok: true, retryAfter: 0, firstRefusal: false };
    }
    const firstRefusal = !b.refusing;
    b.refusing = true;
    return { ok: false, retryAfter: Math.max(1, Math.ceil((1 - b.tokens) / this.perSecond)), firstRefusal };
  }

  /** Drop buckets that have refilled completely (they'd behave exactly like a new one anyway). */
  prune(now: number) {
    const refillMs = (this.capacity / this.perSecond) * 1000;
    for (const [k, b] of this.buckets) if (now - b.at >= refillMs) this.buckets.delete(k);
    if (this.buckets.size >= this.maxKeys) this.buckets.clear(); // a flood of distinct IPs: start over rather than grow without limit
  }

  get size() { return this.buckets.size; }
}

// ---------------------------------------------------------------------------------------------------------
// Who is asking

/** User agents of scripting tools and HTTP libraries. Real browsers never send these. */
const TOOL_START = /^(curl|wget|python-requests|python-urllib|python-httpx|python\/|scrapy|go-http-client|java\/|okhttp|libwww-perl|node-fetch|axios|apache-httpclient|guzzlehttp|ruby|mechanize|colly|httpie|node$)/i;
const TOOL_ANYWHERE = /\b(aiohttp|scrapy|phantomjs)\b/i;
export function isToolAgent(ua: string): boolean {
  const s = ua.trim();
  return !s || TOOL_START.test(s) || TOOL_ANYWHERE.test(s);
}

export interface Crawler { name: string; ua: RegExp; domains: string[] }

/** Search engines we want crawling the public pages. Domains are the ones each company publishes for verification. */
export const CRAWLERS: Crawler[] = [
  {
    name: "Google",
    ua: /Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|AdsBot-Google|Mediapartners-Google|APIs-Google|FeedFetcher-Google|Google-Site-Verification/i,
    domains: ["googlebot.com", "google.com", "googleusercontent.com"],
  },
  { name: "Bing", ua: /bingbot|BingPreview|msnbot|adidxbot/i, domains: ["search.msn.com"] },
  { name: "Apple", ua: /Applebot/i, domains: ["applebot.apple.com"] },
];
export const crawlerFor = (ua: string) => CRAWLERS.find((c) => c.ua.test(ua)) ?? null;

export interface Resolver {
  reverse(ip: string): Promise<string[]>;
  lookup(host: string): Promise<string[]>;
}

export type Verdict = "verified" | "fake" | "unknown";

const normIp = (ip: string) => ip.trim().toLowerCase().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, "");

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error("dns timeout"), { code: "ETIMEOUT" })), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * Reverse lookup, check the domain, forward lookup, check the IP comes back. "No such name" answers are
 * definitive (Google and Bing always publish them), so they mean fake; timeouts and server errors mean
 * "unknown" and the request is simply treated like any other visitor's.
 */
export async function verifyCrawler(ip: string, crawler: Crawler, r: Resolver, timeoutMs = 2000): Promise<Verdict> {
  try {
    const names = (await withTimeout(r.reverse(ip), timeoutMs)).map((n) => n.toLowerCase().replace(/\.$/, ""));
    const host = names.find((n) => crawler.domains.some((d) => n === d || n.endsWith(`.${d}`)));
    if (!host) return "fake";
    const addrs = await withTimeout(r.lookup(host), timeoutMs);
    return addrs.some((a) => normIp(a) === normIp(ip)) ? "verified" : "fake";
  } catch (e) {
    const code = (e as { code?: string }).code;
    return code === "ENOTFOUND" || code === "ENODATA" ? "fake" : "unknown";
  }
}

// ---------------------------------------------------------------------------------------------------------
// The decision

export type Decision =
  | { action: "allow"; crawler?: string }
  | { action: "throttle"; retryAfter: number; log: boolean }
  | { action: "refuse"; reason: "tool" | "fake-crawler" };

export interface GuardDeps {
  buckets: TokenBuckets;
  verdicts: Map<string, { v: Verdict; until: number }>;
  resolver: Resolver;
  now: () => number;
}

/** Steady 2 requests a second per IP, with room for a 240-request burst. */
export const BURST = 240;
export const PER_SECOND = 2;
const VERDICT_TTL_MS = { verified: 24 * 3600_000, fake: 24 * 3600_000, unknown: 5 * 60_000 } as const;
const MAX_VERDICTS = 20_000;

/** First address in X-Forwarded-For. Caddy replaces any copy a visitor sends with the real address. */
export function forwardedIp(xff: string | null): string | null {
  const first = (xff ?? "").split(",")[0].trim();
  return first || null;
}

/** 127.x.x.x and ::1. Caddy always passes the visitor's real address, so these only come from the box itself. */
export function isLoopback(ip: string): boolean {
  const n = normIp(ip);
  return n === "::1" || /^127\.\d+\.\d+\.\d+$/.test(n);
}

export async function judge(req: { ip: string | null; ua: string; path: string }, d: GuardDeps): Promise<Decision> {
  // A direct connection to the app port, which only the box itself can make (the deploy health check,
  // tests). With nothing in front of it, Next fills X-Forwarded-For in with the loopback address itself.
  // Production traffic always arrives through Caddy, carrying the visitor's real address.
  if (!req.ip || isLoopback(req.ip)) return { action: "allow" };
  if (req.path === "/api/health") return { action: "allow" };
  if (req.path.startsWith("/api/") && isToolAgent(req.ua)) return { action: "refuse", reason: "tool" };

  const crawler = crawlerFor(req.ua);
  if (crawler) {
    const now = d.now();
    const key = `${crawler.name}:${normIp(req.ip)}`;
    let hit = d.verdicts.get(key);
    if (!hit || hit.until <= now) {
      const v = await verifyCrawler(req.ip, crawler, d.resolver);
      if (d.verdicts.size >= MAX_VERDICTS) d.verdicts.clear();
      hit = { v, until: now + VERDICT_TTL_MS[v] };
      d.verdicts.set(key, hit);
    }
    if (hit.v === "verified") return { action: "allow", crawler: crawler.name };
    if (hit.v === "fake") return { action: "refuse", reason: "fake-crawler" };
    // unknown: DNS was unavailable, so treat it like any other visitor
  }

  const t = d.buckets.take(normIp(req.ip), d.now());
  return t.ok ? { action: "allow" } : { action: "throttle", retryAfter: t.retryAfter, log: t.firstRefusal };
}

const systemResolver: Resolver = {
  reverse: (ip) => dns.reverse(ip),
  lookup: async (host) => (await dns.lookup(host, { all: true })).map((a) => a.address),
};

/** One shared set of counters per server process (kept on globalThis so dev reloads don't reset it). */
export function guardDeps(): GuardDeps {
  const g = globalThis as unknown as { __sbBotGuard?: GuardDeps };
  g.__sbBotGuard ??= { buckets: new TokenBuckets(BURST, PER_SECOND), verdicts: new Map(), resolver: systemResolver, now: Date.now };
  return g.__sbBotGuard;
}
