import { test } from "node:test";
import assert from "node:assert/strict";
import { paramsFromForm, pctOut, adjAmountOut } from "../lib/admin/params";
import { buildPreview, changedRows, type ImportLookups } from "../lib/admin/import";
import { RULE_SET_V2 } from "../data/pricing-defaults";
import { BATTERY_BUCKETS, CONDITIONS } from "../lib/pricing/types";

function formFrom(p = RULE_SET_V2): Record<string, string> {
  const f: Record<string, string> = {
    standardPct: pctOut(p.marketPercent!.standard), dropoffPct: pctOut(p.marketPercent!.dropoff), courierPct: pctOut(p.marketPercent!.courier),
    minMarginUsd: String(p.minProfitCents / 100), minOfferUsd: String(p.minOfferCents / 100), quoteValidDays: String(p.quoteValidDays),
  };
  for (const c of CONDITIONS) f[`cond_${c}`] = pctOut(p.conditionMultipliers[c]);
  for (const b of BATTERY_BUCKETS) { f[`bat_${b}_type`] = p.batteryDeductions[b].type; f[`bat_${b}_amount`] = adjAmountOut(p.batteryDeductions[b]); }
  for (const l of ["UNLOCKED", "LOCKED", "UNKNOWN"] as const) {
    const a = p.carrierLock[l];
    f[`lock_${l}_type`] = a.type; f[`lock_${l}_amount`] = adjAmountOut(a); f[`lock_${l}_min`] = a.minCents ? String(a.minCents / 100) : "";
  }
  return f;
}

test("pricing form round-trips the current rule set unchanged", () => {
  const r = paramsFromForm(RULE_SET_V2, formFrom());
  assert.ok("params" in r, "error" in r ? r.error : "");
  if ("params" in r) assert.deepEqual(r.params, RULE_SET_V2);
});

test("pricing form: new percentages apply, bad orderings are refused", () => {
  const r = paramsFromForm(RULE_SET_V2, { ...formFrom(), standardPct: "18", dropoffPct: "30" });
  assert.ok("params" in r && r.params.marketPercent!.standard === 0.18 && r.params.marketPercent!.dropoff === 0.3);
  assert.ok("error" in paramsFromForm(RULE_SET_V2, { ...formFrom(), dropoffPct: "40", courierPct: "38" }));
  assert.ok("error" in paramsFromForm(RULE_SET_V2, { ...formFrom(), standardPct: "-5" }));
  assert.ok("error" in paramsFromForm(RULE_SET_V2, { ...formFrom(), minOfferUsd: "" }));
});

const lk: ImportLookups = {
  models: new Map([["iphone-15", { id: "m15", name: "iPhone 15", storages: new Map([[128, "s128"], [256, "s256"]]) }]]),
  current: new Map([["m15|s128|*", 37900], ["m15|s128", 38100]]),
  inventory: new Map([["INV-AAAA-BBBB", { id: "i1", overrideCents: null, label: "iPhone 15 128GB" }]]),
};

test("retail CSV preview: changes, unchanged, errors, duplicates, blanks", () => {
  const csv = "model_slug,storage_gb,condition,price_usd\niphone-15,128,,379\niphone-15,256,,$449\niphone-15,512,,499\niphone-16,128,,1\niphone-15,256,,459\niphone-15,128,FAIR,\niphone-15,128,MINT,300\n";
  const { rows, error } = buildPreview("RETAIL_LIST", csv, lk);
  assert.equal(error, undefined);
  assert.equal(rows[0].error, undefined); assert.equal(rows[0].oldCents, 37900); assert.equal(rows[0].newCents, 37900);
  assert.equal(rows[1].newCents, 44900);
  assert.match(rows[2].error!, /doesn't come in/);
  assert.match(rows[3].error!, /Unknown model/);
  assert.match(rows[4].error!, /twice/);
  assert.equal(rows[5].newCents, null); assert.equal(rows[5].error, undefined);
  assert.match(rows[6].error!, /Condition/);
  assert.deepEqual(changedRows(rows).map((r) => r.line), [3]); // 128 FAIR blank→blank is unchanged; only 256 is new
});

test("inventory + resale CSV preview, and missing columns", () => {
  const inv = buildPreview("INVENTORY_PRICE", "stock_ref,price_usd\ninv-aaaa-bbbb,419\nINV-NOPE-NOPE,1\n", lk);
  assert.equal(inv.rows[0].newCents, 41900); assert.match(inv.rows[1].error!, /Unknown stock_ref/);
  const rb = buildPreview("RESALE_BASIS", "model_slug,storage_gb,market_usd\niphone-15,128,390\niphone-15,256,\n", lk);
  assert.equal(rb.rows[0].oldCents, 38100); assert.equal(rb.rows[0].newCents, 39000); assert.match(rb.rows[1].error!, /required/);
  assert.match(buildPreview("RETAIL_LIST", "slug,price\nx,1\n", lk).error!, /Missing column/);
});
