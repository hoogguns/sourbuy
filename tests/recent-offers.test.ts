import { test } from "node:test";
import assert from "node:assert/strict";
import { agoLabel, buildFeed, carrierLabel, toPublic, type FeedRow } from "../lib/recent-offers";

const NOW = new Date("2026-11-20T18:00:00Z");
const row = (o: Partial<FeedRow> = {}): FeedRow => ({
  created_at: new Date("2026-11-20T15:20:00Z"), model: "iPhone 16 Pro", storage_gb: 256, color: "Desert Titanium",
  condition: "GREAT", battery: "90_93", lock_status: "UNLOCKED", original_carrier: "VERIZON",
  defects: ["Cracked glass, display works"], offer_cents: 54800, ...o,
});

test("a public offer holds the device, its condition and the offer — and nothing about the person", () => {
  const o = toPublic({ ...row(), zip: "84401", financing: "FINANCED", quote_number: "SB-1", status: "ACCEPTED" } as FeedRow, NOW)!;
  assert.deepEqual(o, {
    model: "iPhone 16 Pro", storage: "256GB", color: "Desert Titanium", condition: "Great", battery: "Battery 90–93%",
    carrier: "Verizon, unlocked", damage: ["Cracked glass, display works"], offerCents: 54800, ago: "2 hours ago",
  });
  for (const leak of ["zip", "financing", "quote_number", "status", "created_at", "id", "token"]) assert.ok(!(leak in o), leak);
  assert.ok(!JSON.stringify(o).includes("84401") && !JSON.stringify(o).includes("FINANCED"));
});

test("carrier and lock in plain words; Wi-Fi tablets have none", () => {
  assert.equal(carrierLabel("UNLOCKED", "UNLOCKED", "iPhone 15"), "Bought unlocked");
  assert.equal(carrierLabel("ATT", "LOCKED", "iPhone 15"), "AT&T, locked");
  assert.equal(carrierLabel("TMOBILE", "UNKNOWN", "iPhone 15"), "T-Mobile");
  assert.equal(carrierLabel("UNKNOWN", "UNLOCKED", "iPhone 15"), "Unlocked");
  assert.equal(carrierLabel("UNKNOWN", "UNKNOWN", "iPhone 15"), null);
  assert.equal(carrierLabel("UNLOCKED", "UNLOCKED", "Galaxy Tab S11 Wi-Fi"), null);
  assert.equal(carrierLabel("VERIZON", "LOCKED", "iPad mini (A20 Pro) Wi-Fi + Cellular"), "Verizon, locked");
});

test("ages are rough on purpose", () => {
  const at = (mins: number) => agoLabel(new Date(NOW.getTime() - mins * 60_000), NOW);
  assert.equal(at(12), "In the last hour");
  assert.equal(at(65), "1 hour ago");
  assert.equal(at(23 * 60 + 59), "23 hours ago");
  assert.equal(at(25 * 60), "Yesterday");
  assert.equal(at(5 * 24 * 60), "5 days ago");
});

test("the feed is newest first, shows a repeated quote once, skips unpriced rows and stops at the limit", () => {
  const rows = [
    row({ created_at: new Date("2026-11-20T10:00:00Z") }),
    row({ created_at: new Date("2026-11-20T12:00:00Z") }), // same phone, same answers, asked again: one receipt
    row({ created_at: new Date("2026-11-20T11:00:00Z"), model: "iPhone 15", offer_cents: 30400 }),
    row({ created_at: new Date("2026-11-20T13:00:00Z"), offer_cents: null }),
    row({ created_at: new Date("2026-11-20T14:00:00Z"), model: null }),
    row({ created_at: new Date("2026-11-20T09:00:00Z"), battery: "UNKNOWN", condition: "EXCELLENT", defects: [] }),
  ];
  const feed = buildFeed(rows, NOW);
  assert.deepEqual(feed.map((o) => [o.model, o.ago]), [["iPhone 16 Pro", "6 hours ago"], ["iPhone 15", "7 hours ago"], ["iPhone 16 Pro", "9 hours ago"]]);
  assert.equal(feed[2].battery, null);
  assert.equal(buildFeed(rows, NOW, 2).length, 2);
});
