import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateQuote, resolveDefects, applyAdjustment, isQuoteExpired, quoteExpiresAt } from "../lib/pricing/engine";
import type { PricingContext, QuoteInput, RepairRule } from "../lib/pricing/types";
import { DEFECTS, REPAIR_RULES, RULE_SET_V1 } from "../data/pricing-defaults";

const rules: RepairRule[] = REPAIR_RULES.map((r) => ({ ...r, modelId: null, validated: false }));

const ctx = (over: Partial<PricingContext> = {}): PricingContext => ({
  ruleSetVersion: 1,
  params: RULE_SET_V1,
  defects: DEFECTS,
  repairRules: rules,
  model: { id: "m14p", name: "iPhone 14 Pro", quotingEnabled: true },
  storages: [
    { gb: 128, launchMsrpCents: 99900 },
    { gb: 256, launchMsrpCents: 109900 },
    { gb: 512, launchMsrpCents: 129900 },
    { gb: 1024, launchMsrpCents: null },
  ],
  resaleBases: [{ amountCents: 49000, storageGb: null, approved: true, sourceLabel: "Swappa avg" }],
  requireApprovedBasis: true,
  ...over,
});

const input = (over: Partial<QuoteInput> = {}): QuoteInput => ({
  modelId: "m14p",
  storageGb: 128,
  colorName: "Deep Purple",
  originalCarrier: "VERIZON",
  lockStatus: "UNLOCKED",
  financing: "PAID_OFF",
  battery: "96_99",
  condition: "GREAT",
  defects: [],
  sameDayEligible: false,
  ...over,
});

const ok = (r: ReturnType<typeof calculateQuote>) => {
  assert.equal(r.status, "OK", JSON.stringify(r));
  return r as Extract<typeof r, { status: "OK" }>;
};

test("standard offer follows resale − costs − margin and rounds down to whole dollars", () => {
  const r = ok(calculateQuote(input(), ctx()));
  // 49000 − fees 4410 − ship 1800 − returns 1960 − risk 980 − margin 7350 = 32500
  assert.equal(r.standardOfferCents, 32500);
  assert.equal(r.standardOfferCents % 100, 0);
  const sum = r.lines.reduce((s, l) => s + l.cents, 0);
  assert.ok(sum >= r.standardOfferCents && sum - r.standardOfferCents < 100);
});

test("cracked glass with a working display is priced as a glass repair, not a dead screen", () => {
  const glass = ok(calculateQuote(input({ defects: ["FRONT_GLASS_CRACKED_DISPLAY_OK"] }), ctx()));
  const dead = ok(calculateQuote(input({ defects: ["DISPLAY_DEAD"] }), ctx()));
  assert.equal(glass.standardOfferCents, 32500 - 7500);
  assert.ok(glass.standardOfferCents > dead.standardOfferCents);
});

test("multiple defects deduct independently", () => {
  const r = ok(calculateQuote(input({ defects: ["BACK_GLASS_CRACKED", "CHARGING_PORT"] }), ctx()));
  assert.equal(r.standardOfferCents, 32500 - 9000 - 5500);
  assert.deepEqual(r.appliedDefects.sort(), ["BACK_GLASS_CRACKED", "CHARGING_PORT"]);
});

test("no double deduction: one display replacement covers every display defect", () => {
  const many = ok(calculateQuote(input({ defects: ["DISPLAY_LINES", "DEAD_PIXELS", "TOUCH_FAILURE", "FRONT_GLASS_CRACKED_DISPLAY_OK"] }), ctx()));
  const one = ok(calculateQuote(input({ defects: ["DISPLAY_LINES"] }), ctx()));
  assert.equal(many.standardOfferCents, one.standardOfferCents);
  assert.equal(many.appliedDefects.length, 1);
});

test("front scratches are moot when the display is replaced", () => {
  const r = ok(calculateQuote(input({ defects: ["FRONT_GLASS_SCRATCHES", "DISPLAY_DEAD"] }), ctx()));
  assert.deepEqual(r.appliedDefects, ["DISPLAY_DEAD"]);
  assert.ok(r.suppressedDefects.some((s) => s.code === "FRONT_GLASS_SCRATCHES"));
});

test("duplicate selections never deduct twice", () => {
  const r = ok(calculateQuote(input({ defects: ["CHARGING_PORT", "CHARGING_PORT"] }), ctx()));
  assert.equal(r.standardOfferCents, 32500 - 5500);
});

test("battery buckets deduct per configured rule", () => {
  const low = ok(calculateQuote(input({ battery: "BELOW_85" }), ctx()));
  const mid = ok(calculateQuote(input({ battery: "85_89" }), ctx()));
  const full = ok(calculateQuote(input({ battery: "100" }), ctx()));
  assert.equal(full.standardOfferCents - low.standardOfferCents, 6500);
  assert.equal(full.standardOfferCents - mid.standardOfferCents, 3000);
});

test("same-day reductions: drop-off pays more than courier, both below mail-in", () => {
  const r = ok(calculateQuote(input({ sameDayEligible: true }), ctx()));
  assert.equal(r.dropoffOfferCents, 29500); // 32500 × 0.91 = 29575 → $295
  assert.equal(r.courierOfferCents, 28200); // 32500 × 0.87 = 28275 → $282
  assert.ok(r.standardOfferCents > r.dropoffOfferCents! && r.dropoffOfferCents! > r.courierOfferCents!);
});

test("fulfillment percentages are clamped to configured ranges", () => {
  const params = { ...RULE_SET_V1, fulfillment: { DROPOFF: { pct: 0.5, minPct: 0.07, maxPct: 0.12 }, COURIER: { pct: 0.01, minPct: 0.09, maxPct: 0.17 } } };
  const r = ok(calculateQuote(input({ sameDayEligible: true }), ctx({ params })));
  assert.equal(r.dropoffPct, 0.12);
  assert.equal(r.courierPct, 0.09);
  assert.ok(r.courierOfferCents! <= r.dropoffOfferCents!, "courier capped at drop-off");
});

test("no same-day prices outside the service area", () => {
  const r = ok(calculateQuote(input(), ctx()));
  assert.equal(r.dropoffOfferCents, null);
  assert.equal(r.courierOfferCents, null);
});

test("profit floor holds even on cheap phones", () => {
  const r = ok(calculateQuote(input(), ctx({ resaleBases: [{ amountCents: 12000, storageGb: null, approved: true, sourceLabel: "x" }] })));
  const margin = r.lines.find((l) => l.code === "MARGIN")!;
  assert.equal(margin.cents, -RULE_SET_V1.minProfitCents);
});

test("never a negative payout — below minimum becomes NO_OFFER", () => {
  const r = calculateQuote(input({ defects: ["DISPLAY_DEAD", "FRAME_BENT", "FACE_ID_FAILURE"] }), ctx({ resaleBases: [{ amountCents: 9000, storageGb: null, approved: true, sourceLabel: "x" }] }));
  assert.equal(r.status, "NO_OFFER");
  assert.equal((r as any).code, "BELOW_MINIMUM");
});

test("unapproved market data does not produce an offer", () => {
  const r = calculateQuote(input(), ctx({ resaleBases: [{ amountCents: 49000, storageGb: null, approved: false, sourceLabel: "x" }] }));
  assert.equal(r.status, "MANUAL_REVIEW");
  assert.equal((r as any).code, "INSUFFICIENT_DATA");
});

test("storage step uses launch MSRP gap × retention; unknown MSRP refuses to guess", () => {
  const r = ok(calculateQuote(input({ storageGb: 256 }), ctx()));
  assert.equal(r.lines.find((l) => l.code === "STORAGE")!.cents, 3500); // (1099−999) × 0.35
  const unknown = calculateQuote(input({ storageGb: 1024 }), ctx());
  assert.equal(unknown.status, "MANUAL_REVIEW");
});

test("invalid storage for the model is rejected", () => {
  const r = calculateQuote(input({ storageGb: 64 }), ctx());
  assert.equal((r as any).code, "INVALID_CONFIGURATION");
});

test("restricted devices get no offer; won't-power-on goes to a human", () => {
  assert.equal(calculateQuote(input({ financing: "RESTRICTED" }), ctx()).status, "NO_OFFER");
  assert.equal(calculateQuote(input({ defects: ["NO_POWER"] }), ctx()).status, "MANUAL_REVIEW");
});

test("model-specific repair rule overrides the default", () => {
  const custom: RepairRule[] = [...rules, { defectCode: "FRONT_GLASS_CRACKED_DISPLAY_OK", type: "FIXED", amount: 5000, modelId: "m14p", validated: true }];
  const r = ok(calculateQuote(input({ defects: ["FRONT_GLASS_CRACKED_DISPLAY_OK"] }), ctx({ repairRules: custom })));
  assert.equal(r.standardOfferCents, 32500 - 5000);
});

test("carrier lock deducts a percentage with a floor", () => {
  const r = ok(calculateQuote(input({ lockStatus: "LOCKED" }), ctx()));
  assert.equal(r.lines.find((l) => l.code === "CARRIER_LOCK")!.cents, -4900);
});

test("applyAdjustment clamps and never returns negative", () => {
  assert.equal(applyAdjustment({ type: "PERCENT", amount: 0.38, minCents: 7000, maxCents: 38000 }, 10000), 7000);
  assert.equal(applyAdjustment({ type: "PERCENT", amount: 0.38, minCents: 7000, maxCents: 38000 }, 200000), 38000);
  assert.equal(applyAdjustment({ type: "FIXED", amount: -500 }, 1000), 0);
});

test("resolveDefects ignores unknown codes", () => {
  const r = resolveDefects(["NOT_REAL", "CHARGING_PORT"], DEFECTS, () => 100);
  assert.deepEqual(r.applied, ["CHARGING_PORT"]);
});

test("quote expiration", () => {
  const created = new Date("2026-11-03T00:00:00Z");
  const exp = quoteExpiresAt(created, 14);
  assert.equal(exp.toISOString(), "2026-11-17T00:00:00.000Z");
  assert.equal(isQuoteExpired(exp, new Date("2026-11-16T23:59:59Z")), false);
  assert.equal(isQuoteExpired(exp, new Date("2026-11-17T00:00:00Z")), true);
});
