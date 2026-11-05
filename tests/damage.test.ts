import { test } from "node:test";
import assert from "node:assert/strict";
import { REGION_DEFECTS, UI_DEFECTS, damageIncomplete, damageToEngine, migrateLegacy, regionsFor } from "../lib/damage";
import { DEFECTS } from "../data/pricing-defaults";

const ENGINE_CODES = new Set(DEFECTS.map((d) => d.code));

test("cracked glass with a clearly healthy display gets the glass-only code", () => {
  const r = damageToEngine({ defects: ["FRONT_GLASS_CRACKED"], f: { "crack.display": "YES", "crack.touch": "YES", "crack.marks": "NO" } });
  assert.deepEqual(r.defects, ["FRONT_GLASS_CRACKED_DISPLAY_OK"]);
  assert.equal(r.restricted, false);
});

test("'not sure' about the display is priced as a display repair, never as glass-only", () => {
  const r = damageToEngine({ defects: ["FRONT_GLASS_CRACKED"], f: { "crack.display": "UNSURE", "crack.touch": "YES", "crack.marks": "NO" } });
  assert.deepEqual(r.defects, ["FRONT_GLASS_CRACKED_DISPLAY_DEFECTS"]);
  assert.deepEqual(damageToEngine({ defects: ["FRONT_GLASS_CRACKED"], f: {} }).defects, ["FRONT_GLASS_CRACKED_DISPLAY_DEFECTS"]);
});

test("crack follow-ups add touch, dead-display and Face ID codes", () => {
  const r = damageToEngine({ defects: ["FRONT_GLASS_CRACKED"], f: { "crack.display": "NO", "crack.touch": "NO", "crack.marks": "YES", "crack.faceid": "NO" } });
  assert.deepEqual(r.defects, ["DISPLAY_DEAD", "FACE_ID_FAILURE", "FRONT_GLASS_CRACKED_DISPLAY_DEFECTS", "TOUCH_FAILURE"]);
});

test("screen problems without a crack map to the specific display codes", () => {
  const r = damageToEngine({ defects: ["DISPLAY_PROBLEM"], f: { "screen.issues": "LINES,BURN" } });
  assert.deepEqual(r.defects, ["DISPLAY_LINES", "SCREEN_BURN_IN"]);
  assert.equal(r.followUps["screen.issues"], "LINES,BURN");
  assert.match(damageIncomplete({ defects: ["DISPLAY_PROBLEM"], f: {} }) ?? "", /screen/);
  assert.equal(damageIncomplete({ defects: ["DISPLAY_PROBLEM"], f: { "screen.issues": "TOUCH" } }), null);
  assert.ok(damageIncomplete({ defects: [], f: {} }));
});

test("a phone that got wet while dead picks up the water code; a blocked IMEI is flagged restricted", () => {
  assert.deepEqual(damageToEngine({ defects: ["NO_POWER"], f: { "power.water": "YES" } }).defects, ["NO_POWER", "WATER_EXPOSURE"]);
  assert.equal(damageToEngine({ defects: ["CELLULAR_FAILURE"], f: { "cell.blocked": "YES" } }).restricted, true);
  assert.equal(damageToEngine({ defects: ["CELLULAR_FAILURE"], f: { "cell.blocked": "UNSURE" } }).restricted, false);
});

test("answers for defects that were un-ticked don't leak into the quote", () => {
  const r = damageToEngine({ defects: ["BACK_GLASS_CRACKED"], f: { "back.kind": "HAIRLINE", "crack.display": "NO", "cell.blocked": "YES" } });
  assert.deepEqual(r.defects, ["BACK_GLASS_CRACKED"]);
  assert.deepEqual(r.followUps, { "back.kind": "HAIRLINE" });
  assert.equal(r.restricted, false);
});

test("every code the UI can produce exists in the engine, and every UI defect is on the diagram", () => {
  const everything = damageToEngine({
    defects: Object.keys(UI_DEFECTS),
    f: { "crack.display": "NO", "crack.touch": "NO", "crack.faceid": "NO", "power.water": "YES", "screen.issues": "LINES,SPOTS,COLORS,BURN,TOUCH,BLACK" },
  });
  for (const code of everything.defects) assert.ok(ENGINE_CODES.has(code), code);
  for (const d of Object.keys(UI_DEFECTS)) assert.ok(regionsFor(d as keyof typeof UI_DEFECTS).length > 0, d);
  for (const list of Object.values(REGION_DEFECTS)) for (const d of list) assert.ok(d in UI_DEFECTS, d);
  // follow-up values must fit the quote API's 40-character limit
  for (const v of Object.values(everything.followUps)) assert.ok(v.length <= 40, v);
});

test("iteration-2 drafts keep their crack answers", () => {
  assert.deepEqual(migrateLegacy({ display: "YES", touch: "NO" }), { "crack.display": "YES", "crack.touch": "NO" });
  assert.deepEqual(migrateLegacy({ display: "YES", f: { "crack.display": "NO" } }), { "crack.display": "NO" });
});
