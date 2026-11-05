import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FORMULA, fitFormula, formulaValue, monthsSince, retention, effectiveLaunch } from "../lib/market/formula";
import { parseFeed, parsePrice, parseStorage } from "../lib/market/parse";
import { applyOffset, buildMatcher, matchRows, type CatalogEntry } from "../lib/market/match";
import { decide, DEFAULT_RULES, type CurrentValue } from "../lib/market/decide";
import { checkFeedUrl, isPublicAddress, maskUrl } from "../lib/market/url";
import { cleanFormulaSettings, cleanRules, formulaFor } from "../lib/market/settings";

const NOV5 = new Date("2026-11-05T12:00:00Z");
const d = (s: string) => new Date(`${s}T00:00:00Z`);

// ───────── formula ─────────
test("formula: whole months, so values move once a month", () => {
  assert.equal(monthsSince(d("2026-09-18"), NOV5), 1);
  assert.equal(monthsSince(d("2026-09-05"), NOV5), 2);
  assert.equal(monthsSince(d("2026-12-01"), NOV5), -1);
});

test("formula: launch price × age, storage upcharge only partly counted", () => {
  const tiers = [{ gb: 256, launchMsrpCents: 119_900 }, { gb: 512, launchMsrpCents: 139_900 }, { gb: 2048, launchMsrpCents: 239_900 }];
  // iPhone 18 Pro, 1 month old: 1.0 × 0.78^(1/12) ≈ 0.979
  const v256 = formulaValue(DEFAULT_FORMULA, d("2026-09-18"), tiers, 256, NOV5)!;
  assert.equal(v256, Math.round((retention(DEFAULT_FORMULA, 1) * 119_900) / 100) * 100);
  assert.ok(v256 > 115_000 && v256 < 119_900, String(v256));
  // 2TB: base + half of the $1,200 upcharge
  assert.equal(effectiveLaunch(DEFAULT_FORMULA, tiers, 2048), 119_900 + 60_000);
  const v2t = formulaValue(DEFAULT_FORMULA, d("2026-09-18"), tiers, 2048, NOV5)!;
  assert.ok(v2t > v256 && v2t < 179_900, String(v2t));
  assert.equal(v256 % 100, 0, "whole dollars");
});

test("formula: nothing for unreleased phones, unknown launch prices or missing dates", () => {
  const tiers = [{ gb: 128, launchMsrpCents: 79_900 }, { gb: 256, launchMsrpCents: null }];
  assert.equal(formulaValue(DEFAULT_FORMULA, d("2027-03-01"), tiers, 128, NOV5), null);
  assert.equal(formulaValue(DEFAULT_FORMULA, d("2024-09-20"), tiers, 256, NOV5), null);
  assert.equal(formulaValue(DEFAULT_FORMULA, null, tiers, 128, NOV5), null);
});

test("formula: old phones never fall below the floor", () => {
  const v = formulaValue(DEFAULT_FORMULA, d("2010-06-24"), [{ gb: 16, launchMsrpCents: 59_900 }], 16, NOV5)!;
  assert.equal(v, Math.round((0.08 * 59_900) / 100) * 100);
});

test("formula: fitting recovers the numbers that made the data", () => {
  const truth = { ...DEFAULT_FORMULA, start: 0.9, annual: 0.75 };
  const points = [0, 6, 12, 24, 36, 48, 60, 72].map((m) => ({ months: m, valueCents: Math.round(retention(truth, m) * 100_000), effLaunchCents: 100_000 }));
  const fit = fitFormula(points, DEFAULT_FORMULA)!;
  assert.ok(Math.abs(fit.params.start - 0.9) < 0.01 && Math.abs(fit.params.annual - 0.75) < 0.01, JSON.stringify(fit));
  assert.equal(fitFormula(points.slice(0, 3), DEFAULT_FORMULA), null, "too few points");
});

// ───────── parsing ─────────
test("parse: prices and storage sizes", () => {
  assert.equal(parsePrice("$1,083.50"), 108_350);
  assert.equal(parsePrice("412"), 41_200);
  assert.equal(parsePrice(387), 38_700);
  assert.equal(parsePrice("$3"), null, "too cheap to be a phone");
  assert.equal(parsePrice("$12,000"), null, "too dear");
  assert.equal(parseStorage("256GB"), 256);
  assert.equal(parseStorage("1 TB"), 1024);
  assert.equal(parseStorage("2TB"), 2048);
  assert.equal(parseStorage("300GB"), null);
});

test("parse: CSV with one row per phone and storage", () => {
  const r = parseFeed("Model,Storage,Avg Price,Listings\niPhone 14 Pro,256GB,$387,41\n\"iPhone 14 Pro Max\",1TB,\"$544\",3\n", "text/csv");
  assert.equal(r.format, "CSV");
  assert.deepEqual(r.rows, [
    { text: "iPhone 14 Pro", storageGb: 256, priceCents: 38_700 },
    { text: "iPhone 14 Pro Max", storageGb: 1024, priceCents: 54_400 },
  ]);
});

test("parse: wide table (a column per storage size), as CSV and HTML", () => {
  const csv = parseFeed("Device\t128GB\t256GB\t512GB\niPhone 15\t381\t431\t488\n");
  assert.equal(csv.rows.length, 3);
  assert.deepEqual(csv.rows[1], { text: "iPhone 15", storageGb: 256, priceCents: 43_100 });
  const html = parseFeed(
    "<html><body><table><thead><tr><th>Phone</th><th>128 GB</th><th>256 GB</th></tr></thead><tbody><tr><td><a href=x>Galaxy S24+</a></td><td>$410</td><td>$455&nbsp;</td></tr></tbody></table></body></html>",
    "text/html"
  );
  assert.equal(html.format, "HTML_TABLE");
  assert.deepEqual(html.rows, [
    { text: "Galaxy S24+", storageGb: 128, priceCents: 41_000 },
    { text: "Galaxy S24+", storageGb: 256, priceCents: 45_500 },
  ]);
});

test("parse: JSON array of objects and JSON map", () => {
  const arr = parseFeed(JSON.stringify({ data: [{ model: "iPhone 16", capacity: "128GB", price: { avg: 513 } }, { model: "iPhone 16", capacity: "256GB", price: { avg: 588 } }] }), "application/json");
  assert.equal(arr.format, "JSON");
  assert.deepEqual(arr.rows.map((r) => [r.text, r.storageGb, r.priceCents]), [["iPhone 16", 128, 51_300], ["iPhone 16", 256, 58_800]]);
  const map = parseFeed(JSON.stringify({ "iPhone 13 mini": { "128GB": 243, "256GB": "$283" } }));
  assert.deepEqual(map.rows, [
    { text: "iPhone 13 mini", storageGb: 128, priceCents: 24_300 },
    { text: "iPhone 13 mini", storageGb: 256, priceCents: 28_300 },
  ]);
});

test("parse: plain page with one phone per line", () => {
  const r = parseFeed("<html><body><h1>Prices</h1><p>iPhone 12 Pro 256GB — $254</p><p>Updated daily</p><div>iPhone 12 mini 64GB: $142.00</div></body></html>");
  assert.equal(r.format, "TEXT");
  assert.deepEqual(r.rows, [
    { text: "iPhone 12 Pro 256GB", storageGb: 256, priceCents: 25_400 },
    { text: "iPhone 12 mini 64GB", storageGb: 64, priceCents: 14_200 },
  ]);
});

// ───────── matching ─────────
const S = (gbs: number[], m: string) => gbs.map((gb) => ({ id: `${m}-${gb}`, gb }));
const CAT: CatalogEntry[] = [
  { modelId: "14", name: "iPhone 14", slug: "iphone-14", storages: S([128, 256, 512], "14") },
  { modelId: "14p", name: "iPhone 14 Pro", slug: "iphone-14-pro", storages: S([128, 256], "14p") },
  { modelId: "14pm", name: "iPhone 14 Pro Max", slug: "iphone-14-pro-max", storages: S([128, 256, 1024], "14pm") },
  { modelId: "14plus", name: "iPhone 14 Plus", slug: "iphone-14-plus", storages: S([128], "14plus") },
  { modelId: "16", name: "iPhone 16", slug: "iphone-16", storages: S([128], "16") },
  { modelId: "16e", name: "iPhone 16e", slug: "iphone-16e", storages: S([128], "16e") },
  { modelId: "se3", name: "iPhone SE (3rd generation)", slug: "iphone-se-3", storages: S([64, 128], "se3") },
  { modelId: "s24", name: "Galaxy S24", slug: "galaxy-s24", storages: S([128, 256], "s24") },
  { modelId: "s24p", name: "Galaxy S24+", slug: "galaxy-s24-plus", storages: S([256], "s24p") },
  { modelId: "s24fe", name: "Galaxy S24 FE", slug: "galaxy-s24-fe", storages: S([128], "s24fe") },
];

test("match: near-names don't swallow each other", () => {
  const m = buildMatcher(CAT);
  assert.equal(m("Apple iPhone 14 Pro Max 256GB Unlocked")?.modelId, "14pm");
  assert.equal(m("iPhone 14 Pro (256 GB)")?.modelId, "14p");
  assert.equal(m("iPhone 14 Plus")?.modelId, "14plus");
  assert.equal(m("iPhone 14")?.modelId, "14");
  assert.equal(m("iPhone 16e")?.modelId, "16e");
  assert.equal(m("iPhone 16")?.modelId, "16");
  assert.equal(m("iPhone SE 3")?.modelId, "se3");
  assert.equal(m("iPhone SE (3rd generation)")?.modelId, "se3");
  assert.equal(m("Samsung Galaxy S24+ 256GB")?.modelId, "s24p");
  assert.equal(m("Galaxy S24 Plus")?.modelId, "s24p");
  assert.equal(m("Galaxy S24 FE")?.modelId, "s24fe");
  assert.equal(m("Galaxy S24")?.modelId, "s24");
  assert.equal(m("Galaxy S24 Ultra"), null, "a model we don't carry");
  assert.equal(m("Pixel 9 Pro"), null);
});

test("match: duplicates reduce to their median, filter keeps only some rows, unknown sizes are reported", () => {
  const rows = [
    { text: "iPhone 14 Pro Unlocked Good", storageGb: 256, priceCents: 38_000 },
    { text: "iPhone 14 Pro Unlocked Mint", storageGb: 256, priceCents: 42_000 },
    { text: "iPhone 14 Pro Verizon Good", storageGb: 256, priceCents: 35_000 },
    { text: "iPhone 14 Pro Unlocked", storageGb: 2048, priceCents: 90_000 },
    { text: "iPhone 14 Pro Unlocked", storageGb: null, priceCents: 40_000 },
  ];
  const all = matchRows(rows, CAT);
  assert.deepEqual(all.matched, [{ modelId: "14p", storageId: "14p-256", gb: 256, priceCents: 38_000, rows: 3 }]);
  assert.equal(all.unmatched.length, 2);
  const unlocked = matchRows(rows, CAT, "unlocked");
  assert.equal(unlocked.matched[0].priceCents, 40_000);
  assert.equal(unlocked.matched[0].rows, 2);
});

test("offset: percent then dollars, whole dollars, never below $1", () => {
  assert.equal(applyOffset(40_000, -0.1, 0), 36_000);
  assert.equal(applyOffset(40_000, -0.1, -1_000), 35_000);
  assert.equal(applyOffset(40_050, 0, 0), 40_100);
  assert.equal(applyOffset(5_000, -0.9, -10_000), 100);
});

// ───────── decisions ─────────
const cur = (o: Partial<CurrentValue> = {}): CurrentValue => ({ cents: 40_000, origin: "FORMULA", sourceId: null, approved: true, locked: false, ...o });
const est = (cents: number) => ({ cents, origin: "FORMULA" as const, sourceId: null });

test("decide: hand-set values are never touched", () => {
  assert.equal(decide(cur({ locked: true, origin: "MANUAL" }), est(10_000), DEFAULT_RULES).action, "NONE");
});
test("decide: first values and hidden values wait for Brandon", () => {
  assert.equal(decide(null, est(40_000), DEFAULT_RULES).action, "PROPOSE");
  assert.equal(decide(cur({ approved: false }), est(40_000), DEFAULT_RULES).action, "PROPOSE");
});
test("decide: wobbles are ignored", () => {
  assert.equal(decide(cur(), est(40_400), DEFAULT_RULES).action, "NONE"); // $4 and 1%
  assert.equal(decide(cur({ origin: "LEGACY" }), est(40_400), DEFAULT_RULES).action, "NONE");
});
test("decide: same-source drift applies by itself up to the limit", () => {
  assert.equal(decide(cur(), est(37_000), DEFAULT_RULES).action, "APPLY");
  assert.equal(decide(cur(), est(46_000), DEFAULT_RULES).action, "APPLY"); // exactly 15%
  assert.equal(decide(cur(), est(46_400), DEFAULT_RULES).action, "PROPOSE");
  assert.equal(decide(cur(), est(37_000), { ...DEFAULT_RULES, autoApply: false }).action, "PROPOSE");
  const feed = { cents: 37_000, origin: "FEED" as const, sourceId: "a" };
  assert.equal(decide(cur({ origin: "FEED", sourceId: "a" }), feed, DEFAULT_RULES).action, "APPLY");
});
test("decide: a different source always needs a yes", () => {
  assert.equal(decide(cur({ origin: "LEGACY" }), est(37_000), DEFAULT_RULES).action, "PROPOSE");
  assert.equal(decide(cur({ origin: "FEED", sourceId: "a" }), { cents: 37_000, origin: "FEED", sourceId: "b" }, DEFAULT_RULES).action, "PROPOSE");
  assert.equal(decide(cur(), { cents: 37_000, origin: "FEED", sourceId: "a" }, DEFAULT_RULES).action, "PROPOSE");
});

// ───────── links ─────────
test("links: https only, public addresses only, secrets masked", () => {
  assert.equal(checkFeedUrl("https://prices.example.com/feed.csv?token=abc"), null);
  assert.match(checkFeedUrl("http://prices.example.com/")!, /https/);
  assert.match(checkFeedUrl("https://127.0.0.1/x")!, /public name/);
  assert.match(checkFeedUrl("https://localhost/x")!, /public name/);
  assert.match(checkFeedUrl("https://user:pw@example.com/x")!, /token/);
  assert.match(checkFeedUrl("https://example.com:8443/x")!, /port/);
  for (const ip of ["10.0.0.5", "127.0.0.1", "169.254.169.254", "172.20.1.1", "192.168.1.1", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "0.0.0.0"])
    assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ["8.8.8.8", "104.18.2.3", "2606:4700::1111"]) assert.equal(isPublicAddress(ip), true, ip);
  const masked = maskUrl("https://data.example.com/secret-path-123456789/prices.csv?key=TOPSECRET");
  assert.ok(!masked.includes("TOPSECRET") && !masked.includes("123456789"), masked);
});

test("settings: bad numbers fall back to safe defaults", () => {
  const s = cleanFormulaSettings({ default: { start: 5, annual: "0.7" }, byManufacturer: { samsung: { start: 0.7 }, "BAD KEY": {} } });
  assert.equal(s.default.start, 1.0);
  assert.equal(s.default.annual, 0.7);
  assert.equal(formulaFor(s, "samsung").start, 0.7);
  assert.equal(formulaFor(s, "samsung").annual, 0.7, "unset fields inherit the default");
  assert.equal(formulaFor(s, "apple"), s.default);
  assert.deepEqual(Object.keys(s.byManufacturer), ["samsung"]);
  assert.equal(cleanRules({ maxAutoChangePct: -1, autoApply: false }).maxAutoChangePct, 0.15);
  assert.equal(cleanRules({ autoApply: false }).autoApply, false);
});
