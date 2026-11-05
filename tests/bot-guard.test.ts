import { test } from "node:test";
import assert from "node:assert/strict";
import { CRAWLERS, TokenBuckets, forwardedIp, isLoopback, isToolAgent, judge, verifyCrawler, type GuardDeps, type Resolver } from "../lib/bot-guard";

const google = CRAWLERS[0];
const notFound = () => Promise.reject(Object.assign(new Error("nope"), { code: "ENOTFOUND" }));

/** A fake DNS: PTR records by IP, A/AAAA records by name. */
function fakeDns(ptr: Record<string, string[]>, a: Record<string, string[]>, calls = { n: 0 }): Resolver {
  return {
    reverse: (ip) => { calls.n++; return ip in ptr ? Promise.resolve(ptr[ip]) : notFound(); },
    lookup: (host) => (host in a ? Promise.resolve(a[host]) : notFound()),
  };
}

const REAL_GOOGLE_IP = "66.249.66.1";
const dns = fakeDns(
  { [REAL_GOOGLE_IP]: ["crawl-66-249-66-1.googlebot.com"], "203.0.113.7": ["evil.example.com"], "203.0.113.8": ["crawl-1.googlebot.com.evil.example"] },
  { "crawl-66-249-66-1.googlebot.com": [REAL_GOOGLE_IP], "crawl-1.googlebot.com.evil.example": ["203.0.113.8"] }
);
const GOOGLEBOT_UA = "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

function deps(resolver: Resolver = dns, capacity = 5, perSecond = 1): GuardDeps & { clock: { t: number } } {
  const clock = { t: 1_000_000 };
  return { buckets: new TokenBuckets(capacity, perSecond), verdicts: new Map(), resolver, now: () => clock.t, clock };
}

test("buckets: a burst is allowed, then the caller waits, then tokens come back", () => {
  const b = new TokenBuckets(3, 1);
  const t0 = 0;
  assert.ok(b.take("a", t0).ok && b.take("a", t0).ok && b.take("a", t0).ok);
  const refused = b.take("a", t0);
  assert.equal(refused.ok, false);
  assert.equal(refused.retryAfter, 1);
  assert.equal(refused.firstRefusal, true);
  assert.equal(b.take("a", t0).firstRefusal, false, "only the first refusal of a run is logged");
  assert.ok(b.take("a", t0 + 1000).ok, "one token back after a second");
  assert.ok(b.take("b", t0).ok, "other IPs are unaffected");
});

test("buckets: idle callers are pruned and memory can't grow without limit", () => {
  const b = new TokenBuckets(2, 1, 3);
  b.take("a", 0); b.take("b", 0); b.take("c", 0);
  b.take("d", 10_000); // full again by now → a, b, c dropped
  assert.equal(b.size, 1);
  const flood = new TokenBuckets(2, 1, 3);
  for (const k of ["a", "b", "c", "d"]) flood.take(k, 0); // nobody has refilled yet: start over
  assert.ok(flood.size <= 3);
});

test("scripting tools are recognised; browsers and our own test runner aren't", () => {
  for (const ua of ["curl/8.4.0", "Wget/1.21.4", "python-requests/2.32.3", "Python-urllib/3.12", "Python/3.11 aiohttp/3.9.1", "Scrapy/2.11.2 (+https://scrapy.org)", "Go-http-client/2.0", "node", "axios/1.7.2", "", "   "]) {
    assert.equal(isToolAgent(ua), true, ua);
  }
  for (const ua of [IPHONE_UA, GOOGLEBOT_UA, "Playwright/1.55.0", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"]) {
    assert.equal(isToolAgent(ua), false, ua);
  }
});

test("crawler check: real Googlebot passes, impostors fail, DNS outages are inconclusive", async () => {
  assert.equal(await verifyCrawler(REAL_GOOGLE_IP, google, dns), "verified");
  assert.equal(await verifyCrawler("203.0.113.7", google, dns), "fake", "PTR not on Google's domain");
  assert.equal(await verifyCrawler("203.0.113.8", google, dns), "fake", "googlebot.com must be the real suffix");
  assert.equal(await verifyCrawler("203.0.113.9", google, dns), "fake", "no PTR record at all");
  const spoofedPtr = fakeDns({ "203.0.113.10": ["crawl-x.googlebot.com"] }, { "crawl-x.googlebot.com": ["66.249.66.2"] });
  assert.equal(await verifyCrawler("203.0.113.10", google, spoofedPtr), "fake", "forward lookup must return the same IP");
  const down: Resolver = { reverse: () => Promise.reject(Object.assign(new Error("x"), { code: "ESERVFAIL" })), lookup: notFound };
  assert.equal(await verifyCrawler(REAL_GOOGLE_IP, google, down), "unknown");
  const slow: Resolver = { reverse: () => new Promise(() => {}), lookup: notFound };
  assert.equal(await verifyCrawler(REAL_GOOGLE_IP, google, slow, 20), "unknown", "a hung DNS server doesn't hang the request");
  const mapped = fakeDns({ "::ffff:66.249.66.1": ["crawl-66-249-66-1.googlebot.com"] }, { "crawl-66-249-66-1.googlebot.com": [REAL_GOOGLE_IP] });
  assert.equal(await verifyCrawler("::ffff:66.249.66.1", google, mapped), "verified", "IPv4-mapped IPv6 compares equal");
});

test("judge: verified Google is never throttled; DNS is asked once and cached", async () => {
  const calls = { n: 0 };
  const d = deps(fakeDns({ [REAL_GOOGLE_IP]: ["crawl-66-249-66-1.googlebot.com"] }, { "crawl-66-249-66-1.googlebot.com": [REAL_GOOGLE_IP] }, calls), 2, 1);
  for (let i = 0; i < 50; i++) {
    const r = await judge({ ip: REAL_GOOGLE_IP, ua: GOOGLEBOT_UA, path: "/sell-my-iphone" }, d);
    assert.deepEqual(r, { action: "allow", crawler: "Google" });
  }
  assert.equal(calls.n, 1);
});

test("judge: a fake Googlebot is refused; an ordinary visitor is throttled after the burst", async () => {
  const d = deps(dns, 3, 1);
  assert.deepEqual(await judge({ ip: "203.0.113.7", ua: GOOGLEBOT_UA, path: "/" }, d), { action: "refuse", reason: "fake-crawler" });
  const visitor = { ip: "198.51.100.4", ua: IPHONE_UA, path: "/sell" };
  for (let i = 0; i < 3; i++) assert.equal((await judge(visitor, d)).action, "allow");
  assert.deepEqual(await judge(visitor, d), { action: "throttle", retryAfter: 1, log: true });
  d.clock.t += 1000;
  assert.equal((await judge(visitor, d)).action, "allow");
});

test("judge: Google with DNS down is treated like a normal visitor, not refused", async () => {
  const down: Resolver = { reverse: () => Promise.reject(Object.assign(new Error("x"), { code: "ETIMEOUT" })), lookup: notFound };
  const d = deps(down, 1, 1);
  assert.equal((await judge({ ip: REAL_GOOGLE_IP, ua: GOOGLEBOT_UA, path: "/" }, d)).action, "allow");
  assert.equal((await judge({ ip: REAL_GOOGLE_IP, ua: GOOGLEBOT_UA, path: "/" }, d)).action, "throttle");
});

test("judge: scripting tools are refused on APIs only; health checks and direct local requests always pass", async () => {
  const d = deps(dns, 1, 1);
  assert.deepEqual(await judge({ ip: "198.51.100.5", ua: "python-requests/2.32.3", path: "/api/quote" }, d), { action: "refuse", reason: "tool" });
  assert.equal((await judge({ ip: "198.51.100.5", ua: "curl/8.4.0", path: "/api/health" }, d)).action, "allow");
  assert.equal((await judge({ ip: "198.51.100.6", ua: "curl/8.4.0", path: "/faq" }, d)).action, "allow", "pages: rate limits only");
  for (let i = 0; i < 20; i++) assert.equal((await judge({ ip: null, ua: "curl/8.4.0", path: "/api/quote" }, d)).action, "allow");
  // Next fills X-Forwarded-For in with the loopback address when nothing sits in front of it.
  for (const ip of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) {
    for (let i = 0; i < 20; i++) assert.equal((await judge({ ip, ua: "curl/8.4.0", path: "/api/quote" }, d)).action, "allow", ip);
  }
});

test("loopback addresses are recognised; look-alikes aren't", () => {
  for (const ip of ["127.0.0.1", "127.1.2.3", "::1", "::ffff:127.0.0.1"]) assert.equal(isLoopback(ip), true, ip);
  for (const ip of ["128.0.0.1", "10.0.0.1", "198.51.100.4", "::2", "2001:db8::1", "127.0.0.1.evil"]) assert.equal(isLoopback(ip), false, ip);
});

test("forwarded IP: first address, blank means a direct connection", () => {
  assert.equal(forwardedIp("198.51.100.1, 10.0.0.2"), "198.51.100.1");
  assert.equal(forwardedIp(" 2001:db8::1 "), "2001:db8::1");
  assert.equal(forwardedIp(""), null);
  assert.equal(forwardedIp(null), null);
});
