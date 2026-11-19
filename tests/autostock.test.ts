import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MARKET_SOURCES, listSourceLabel, roundToX9Cents } from "../lib/retail/pricing";

const migration = readFileSync(new URL("../supabase/migrations/0008_auto_stock.sql", import.meta.url), "utf8");

test("auto-stocked list prices are refreshed by “Refresh from market”, hand-set ones aren't", () => {
  assert.ok(migration.includes("'MARKET_X9'"), "the migration writes MARKET_X9");
  assert.deepEqual(MARKET_SOURCES, ["SWAPPA_X9", "MARKET_X9"]);
  assert.ok(!MARKET_SOURCES.includes("MANUAL") && !MARKET_SOURCES.includes("CSV"));
  assert.equal(listSourceLabel("MARKET_X9"), "market ×$X9 (auto, from a buyback)");
  assert.equal(listSourceLabel("SWAPPA_X9"), "market ×$X9");
  assert.equal(listSourceLabel(null), "");
});

test("the database's stock references use the same no-lookalike alphabet as newReference()", () => {
  const security = readFileSync(new URL("../lib/security.ts", import.meta.url), "utf8");
  const alphabet = /ALPHABET = "([A-Z0-9]+)"/.exec(security)?.[1];
  assert.ok(alphabet && alphabet.length === 32);
  assert.ok(migration.includes(`'${alphabet}'`), "migration 0008 copies lib/security.ts ALPHABET");
});

test("the migration stocks on arrival and lists after inspection (statuses match lib/admin/statuses.ts)", () => {
  const statuses = readFileSync(new URL("../lib/admin/statuses.ts", import.meta.url), "utf8");
  for (const s of ["DEVICE_RECEIVED", "INSPECTION_IN_PROGRESS", "INSPECTION_COMPLETED", "PAYOUT_APPROVED", "PAYOUT_PROCESSING", "PAID", "CANCELLED"]) {
    assert.ok(statuses.includes(`"${s}"`), `${s} is a real buyback status`);
    assert.ok(migration.includes(`'${s}'`), `${s} is handled by the trigger`);
  }
  // Same rounding as the SQL tested in e2e/autostock.spec.ts.
  assert.equal(roundToX9Cents(71300), 70900);
  assert.equal(roundToX9Cents(64400), 63900);
});
