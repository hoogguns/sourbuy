import { test } from "node:test";
import assert from "node:assert/strict";
import { roundToX9Cents, resolveItemPrice } from "../lib/retail/pricing";
import { parseCsv, csvRecords, toCsv, parseUsdToCents } from "../lib/csv";
import { calculateQuote } from "../lib/pricing/engine";
import type { PricingContext, QuoteInput, RepairRule } from "../lib/pricing/types";
import { DEFECTS, REPAIR_RULES, RULE_SET_V2 } from "../data/pricing-defaults";
import { SWAPPA_SALE_BY_STORAGE, marketAnomalies } from "../data/market-2026-11-03";
import { MODELS } from "../data/catalog";

test("retail rounding: nearest $X9, ties round down", () => {
  const cases: [number, number][] = [[143, 139], [446, 449], [144, 139], [149, 149], [150, 149], [154, 149], [155, 159], [9, 9], [3, 9], [1999, 1999], [2003, 1999]];
  for (const [usd, want] of cases) assert.equal(roundToX9Cents(usd * 100), want * 100, `$${usd}`);
});

test("retail price resolution: override > condition price > model price > hidden", () => {
  const list = [{ condition: null, priceCents: 44900 }, { condition: "FAIR" as const, priceCents: 39900 }];
  assert.equal(resolveItemPrice({ priceOverrideCents: 41900, condition: "FAIR" }, list), 41900);
  assert.equal(resolveItemPrice({ priceOverrideCents: null, condition: "FAIR" }, list), 39900);
  assert.equal(resolveItemPrice({ priceOverrideCents: null, condition: "GREAT" }, list), 44900);
  assert.equal(resolveItemPrice({ priceOverrideCents: null, condition: "GREAT" }, []), null);
});

test("CSV: quotes, embedded commas/newlines, BOM, CRLF, blank lines", () => {
  const text = '﻿model_slug,Storage GB,price_usd\r\n"iphone-16-pro",256,"$1,299.00"\r\n\r\n"a ""quoted"" one",128,"line\nbreak"\n';
  assert.deepEqual(parseCsv(text)[1], ["iphone-16-pro", "256", "$1,299.00"]);
  const recs = csvRecords(text);
  assert.equal(recs.length, 2);
  assert.equal(recs[0].storage_gb, "256");
  assert.equal(recs[1].model_slug, 'a "quoted" one');
  assert.equal(recs[1].price_usd, "line\nbreak");
  assert.equal(parseCsv(toCsv([["a,b", 'x"y', 3]]))[0].join("|"), 'a,b|x"y|3');
  assert.equal(parseUsdToCents("$1,299.00"), 129900);
  assert.equal(parseUsdToCents("449"), 44900);
  assert.equal(parseUsdToCents("abc"), null);
  assert.equal(parseUsdToCents("-5"), null);
});

const rules: RepairRule[] = REPAIR_RULES.map((r) => ({ ...r, modelId: null, validated: false }));
const ctx = (marketUsd: number, over: Partial<PricingContext> = {}): PricingContext => ({
  ruleSetVersion: 2, params: RULE_SET_V2, defects: DEFECTS, repairRules: rules,
  model: { id: "m", name: "iPhone 15", quotingEnabled: true },
  storages: [{ gb: 128, launchMsrpCents: 79900 }],
  resaleBases: [{ amountCents: marketUsd * 100, storageGb: 128, approved: true, sourceLabel: "Swappa" }],
  requireApprovedBasis: true, ...over,
});
const input = (over: Partial<QuoteInput> = {}): QuoteInput => ({
  modelId: "m", storageGb: 128, colorName: "Black", originalCarrier: "UNLOCKED", lockStatus: "UNLOCKED",
  financing: "PAID_OFF", battery: "100", condition: "GREAT", defects: [], sameDayEligible: true, ...over,
});

test("v2: standard −20%, drop-off −33%, courier −38% of market value", () => {
  const r = calculateQuote(input(), ctx(381));
  assert.equal(r.status, "OK");
  if (r.status !== "OK") return;
  assert.equal(r.standardOfferCents, 30400); // 381 × 0.80 = 304.80 → $304
  assert.equal(r.dropoffOfferCents, 25500); // 381 × 0.67 = 255.27 → $255
  assert.equal(r.courierOfferCents, 23600); // 381 × 0.62 = 236.22 → $236
  assert.ok(r.dropoffPct! > 0 && r.courierPct! > r.dropoffPct!);
});

test("v2: repairs still come off every method", () => {
  const r = calculateQuote(input({ defects: ["FRONT_GLASS_CRACKED_DISPLAY_OK"] }), ctx(381));
  if (r.status !== "OK") return assert.fail(r.reason);
  assert.equal(r.standardOfferCents, 30400 - 7500);
  assert.equal(r.courierOfferCents, Math.floor((38100 * 0.62 - 7500) / 100) * 100);
});

test("v2: minimum margin protects cheap phones", () => {
  const r = calculateQuote(input({ sameDayEligible: false }), ctx(83)); // SE 2nd gen 64GB
  if (r.status !== "OK") return assert.fail(r.reason);
  assert.equal(r.lines.find((l) => l.code === "MARGIN")!.cents, -2500); // 20% would only be $16.60
  assert.equal(r.standardOfferCents, 5800);
});

test("v2: a same-day option below the minimum offer disappears instead of going negative", () => {
  const r = calculateQuote(input({ defects: ["DISPLAY_DEAD"] }), ctx(110));
  if (r.status !== "OK") return; // NO_OFFER is also acceptable
  for (const v of [r.standardOfferCents, r.dropoffOfferCents, r.courierOfferCents]) assert.ok(v === null || v >= 500);
});

test("market data covers real tiers only, and anomalies are flagged", () => {
  for (const [slug, rows] of Object.entries(SWAPPA_SALE_BY_STORAGE)) {
    const m = MODELS.find((x) => x.slug === slug);
    assert.ok(m, slug);
    for (const [gb] of rows) assert.ok(m!.storage.some((s) => s.gb === gb), `${slug} ${gb}`);
  }
  assert.ok(marketAnomalies().some((a) => a.slug === "iphone-13-pro" && a.gb === 1024));
});
