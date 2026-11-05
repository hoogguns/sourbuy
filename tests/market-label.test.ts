import { test } from "node:test";
import assert from "node:assert/strict";
import { displayDetail, formatMarketDate, marketLabel } from "../lib/market-label";

test("market label: no source name, date only, US short format", () => {
  assert.equal(marketLabel("FEED", new Date("2026-11-03T15:00:00Z")), "Market data, Nov 3, 2026");
  assert.equal(marketLabel("MANUAL", "2026-11-05"), "Market data, Nov 5, 2026");
  assert.equal(marketLabel("LEGACY", null), "Market data");
});

test("market label: formula values say estimate", () => {
  assert.equal(marketLabel("FORMULA", "2026-11-05"), "Market estimate, Nov 5, 2026");
});

test("market label: the date is Utah's calendar day, not UTC's", () => {
  // 03:00 UTC on Nov 4 is still the evening of Nov 3 in Utah.
  assert.equal(formatMarketDate(new Date("2026-11-04T03:00:00Z")), "Nov 3, 2026");
});

test("old frozen quotes are relabelled for display", () => {
  assert.equal(displayDetail("Swappa market data, 2026-11-03"), "Market data, Nov 3, 2026");
  assert.equal(displayDetail("Swappa market data, 2026-11-03T18:22:01.000Z"), "Market data, Nov 3, 2026");
  assert.equal(displayDetail("Admin-set value"), "Market data");
  assert.equal(displayDetail("Estimated repair cost"), "Estimated repair cost");
  assert.equal(displayDetail(undefined), undefined);
});
