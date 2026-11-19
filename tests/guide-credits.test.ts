import { test } from "node:test";
import assert from "node:assert/strict";
import { CREDITS_MAX, CREDITS_POSTS_URL, creditDate, highlightParts, parseCredits, placementFor, showCreditsOn, shuffled } from "../lib/guide-credits";

const ORIGIN = "https://sourbuy.com";
const post = (id: number, date: string, title = `Guide ${id}`, excerpt = "<p>A cracked screen doesn&#8217;t automatically kill your phone&#8217;s resale value. Learn more.</p>") =>
  ({ id, date, link: `${ORIGIN}/selling-tech-guides/guide-${id}/`, title: { rendered: title }, excerpt: { rendered: excerpt }, categories: [5] });

test("the feed asks for one post more than it shows, with dates, published only", () => {
  assert.match(CREDITS_POSTS_URL, /^\/selling-tech-guides\/\?rest_route=\/wp\/v2\/posts&per_page=8&/);
  assert.match(CREDITS_POSTS_URL, /_fields=[^&]*date/);
});

test("the newest guide is skipped (the home page strip shows it) and at most 7 roll", () => {
  const posts = Array.from({ length: 9 }, (_, i) => post(i + 1, `2026-11-${String(i + 1).padStart(2, "0")}T09:00:00`));
  const out = parseCredits(posts, [{ id: 5, name: "Cracked &amp; Broken" }], ORIGIN);
  assert.equal(out.length, CREDITS_MAX);
  assert.equal(out[0].id, 8, "9 is the newest, so it starts at 8");
  assert.ok(!out.some((c) => c.id === 9));
  assert.equal(out[0].category, "Cracked & Broken");
  assert.equal(out[0].href, "/selling-tech-guides/guide-8/");
  assert.equal(out[0].date, "November 8, 2026");
});

test("fewer posts: still skips the newest; junk and other sites' links are dropped", () => {
  const out = parseCredits([post(1, "2026-11-01T09:00:00"), post(2, "2026-11-02T09:00:00"), { id: 3, link: "https://evil.example/x", title: { rendered: "x" }, date: "2026-11-03T09:00:00" }, null, "nope"], null, ORIGIN);
  assert.deepEqual(out.map((c) => c.id), [1]);
  assert.deepEqual(parseCredits({ code: "rest_error" }, null, ORIGIN), []);
});

test("dates read as the site's own day, never shifted by time zones", () => {
  assert.equal(creditDate("2026-11-09T23:59:00"), "November 9, 2026");
  assert.equal(creditDate("2026-11-09T00:01:00"), "November 9, 2026");
  assert.equal(creditDate("yesterday"), "");
  assert.equal(creditDate(undefined), "");
});

test("the highlighter covers the heart of the first sentence", () => {
  const h = highlightParts("A cracked screen doesn't automatically kill your Samsung S24 Ultra's resale value. Learn when fixing it makes sense.");
  assert.equal(h.lead, "A cracked screen ");
  assert.equal(h.mark, "doesn't automatically kill your Samsung S24 Ultra's resale value.");
  assert.equal(h.rest, " Learn when fixing it makes sense.");
  assert.deepEqual(highlightParts("Short one."), { lead: "Short one.", mark: "", rest: "" });
  assert.deepEqual(highlightParts("no sentence end at all here just words and more words"), { lead: "no sentence end at all here just words and more words", mark: "", rest: "" });
});

test("shuffle keeps every guide, varies with the seed, and is repeatable", () => {
  const list = [1, 2, 3, 4, 5, 6, 7];
  const a = shuffled(list, 0.123), b = shuffled(list, 0.123), c = shuffled(list, 0.789);
  assert.deepEqual(a, b);
  assert.deepEqual([...a].sort(), list);
  assert.notDeepEqual(a, c);
  assert.deepEqual(list, [1, 2, 3, 4, 5, 6, 7], "input untouched");
});

test("each page gets its own spot, the same every visit, and both sides get used", () => {
  assert.deepEqual(placementFor("condition-guide"), placementFor("condition-guide"));
  const sides = new Set(["how-it-works", "condition-guide", "faq", "same-day-utah", "how-we-price-damage", "sell-iphone-ogden", "sell-iphone-provo"].map((p) => placementFor(p).side));
  assert.deepEqual([...sides].sort(), ["left", "right"]);
});

test("the footer roll stays off pages where people are busy", () => {
  for (const p of ["/", "/quote", "/quote/abc", "/track/xyz", "/admin", "/admin/orders", "/account", "/login"]) assert.equal(showCreditsOn(p), false, p);
  for (const p of ["/contact", "/faq", "/how-it-works", "/sell-cracked-iphone", "/quoted"]) assert.equal(showCreditsOn(p), true, p);
});
