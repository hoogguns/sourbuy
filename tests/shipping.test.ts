import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isCompleteAddress, isTrackingNumber, labelStatusAdvances, nextBuybackStatus, pickRate, toShippoAddress, tokensMatch, webhookToken, withLabelEmail, type Rate,
} from "../lib/shipping/core";
import { acceptSchema, shipAddressSchema } from "../lib/validation";
import { orderAccepted } from "../lib/email-templates";
import { ATTESTATIONS } from "../lib/accept-copy";

const rate = (id: string, amount: string, provider = "USPS", token = "usps_ground_advantage"): Rate =>
  ({ object_id: id, amount, currency: "USD", provider, servicelevel: { token, name: token } });

test("the cheapest USPS rate wins; other carriers and currencies never do", () => {
  assert.equal(pickRate([rate("pri", "9.85", "USPS", "usps_priority"), rate("ga", "5.40"), rate("ups", "3.00", "UPS", "ups_ground")])?.object_id, "ga");
  assert.equal(pickRate([{ ...rate("cad", "1.00"), currency: "CAD" }, rate("ga", "5.40")])?.object_id, "ga");
  assert.equal(pickRate([rate("x", "not a number"), rate("ups", "3.00", "UPS")]), null);
  assert.equal(pickRate([]), null);
});

test("addresses: complete US addresses only, and Shippo gets them as domestic", () => {
  const a = { name: "Sam Seller", street1: "123 Main St", city: "Ogden", state: "UT", zip: "84401" };
  assert.ok(isCompleteAddress(a));
  assert.ok(isCompleteAddress({ ...a, zip: "84401-1234" }));
  assert.ok(!isCompleteAddress({ ...a, state: "XX" }));
  assert.ok(!isCompleteAddress({ ...a, zip: "8440" }));
  assert.ok(!isCompleteAddress({ ...a, name: " " }));
  assert.ok(!isCompleteAddress(null));
  assert.deepEqual(toShippoAddress({ ...a, street2: "" }), { ...a, company: undefined, street2: undefined, country: "US", phone: undefined, email: undefined });
});

test("our side of a label always carries an email: our own, or else the alert email", () => {
  const us = { name: "Sour Buy", street1: "1 Main St", city: "Tooele", state: "UT", zip: "84074", phone: "8015550100" };
  assert.equal(withLabelEmail({ ...us, email: " ship@sourbuy.com " }, "alerts@sourbuy.com")?.email, "ship@sourbuy.com");
  assert.equal(withLabelEmail(us, "alerts@sourbuy.com")?.email, "alerts@sourbuy.com", "falls back to admin_email");
  assert.equal(withLabelEmail({ ...us, email: "not an email" }, "alerts@sourbuy.com")?.email, "alerts@sourbuy.com");
  assert.equal(withLabelEmail({ ...us, email: "" }, "a@b.co")?.phone, "8015550100", "keeps the rest of the address");
  assert.equal(withLabelEmail(us, ""), null);
  assert.equal(withLabelEmail(us, null), null);
  assert.equal(withLabelEmail(us, 42), null);
});

test("the webhook token comes from the API token, and is checked in constant time", () => {
  const t = webhookToken("shippo_test_abc");
  assert.equal(t.length, 40);
  assert.equal(t, webhookToken("shippo_test_abc"), "stable");
  assert.notEqual(t, webhookToken("shippo_live_abc"), "changes with the API token");
  assert.ok(tokensMatch(t, t));
  assert.ok(!tokensMatch(t.slice(0, -1) + (t.endsWith("a") ? "b" : "a"), t));
  assert.ok(!tokensMatch("", t) && !tokensMatch(null, t) && !tokensMatch(t + "x", t));
});

test("USPS scans only ever move a buyback forward, from the early mail-in steps", () => {
  assert.equal(nextBuybackStatus("AWAITING_SHIPMENT", "TRANSIT"), "SHIPMENT_IN_TRANSIT");
  assert.equal(nextBuybackStatus("QUOTE_ACCEPTED", "TRANSIT"), "SHIPMENT_IN_TRANSIT");
  assert.equal(nextBuybackStatus("SHIPMENT_IN_TRANSIT", "DELIVERED"), "DEVICE_RECEIVED");
  assert.equal(nextBuybackStatus("AWAITING_SHIPMENT", "DELIVERED"), "DEVICE_RECEIVED", "a missed in-transit scan doesn't matter");
  for (const late of ["DEVICE_RECEIVED", "INSPECTION_COMPLETED", "PAID", "CANCELLED", "ACTION_REQUIRED"]) {
    assert.equal(nextBuybackStatus(late, "TRANSIT"), null, late);
    assert.equal(nextBuybackStatus(late, "DELIVERED"), null, late);
  }
  for (const s of ["PRE_TRANSIT", "RETURNED", "FAILURE", "UNKNOWN"] as const) assert.equal(nextBuybackStatus("AWAITING_SHIPMENT", s), null, s);
});

test("a label's own status never goes backwards, but problems always register", () => {
  assert.ok(labelStatusAdvances("CREATED", "PRE_TRANSIT"));
  assert.ok(labelStatusAdvances("CREATED", "DELIVERED"));
  assert.ok(labelStatusAdvances("TRANSIT", "DELIVERED"));
  assert.ok(!labelStatusAdvances("DELIVERED", "TRANSIT"), "late scan");
  assert.ok(!labelStatusAdvances("TRANSIT", "TRANSIT"), "replay");
  assert.ok(!labelStatusAdvances("TRANSIT", "UNKNOWN"));
  assert.ok(labelStatusAdvances("TRANSIT", "FAILURE"));
  assert.ok(labelStatusAdvances("FAILURE", "DELIVERED"), "delivered after a hiccup still counts");
  assert.ok(!labelStatusAdvances("FAILURE", "TRANSIT"));
});

test("tracking numbers from a webhook are checked before we look them up", () => {
  assert.ok(isTrackingNumber("9205590164917312751089"));
  assert.ok(!isTrackingNumber("../../etc/passwd"));
  assert.ok(!isTrackingNumber("92055 9016"));
  assert.ok(!isTrackingNumber(12345678));
});

const accept = (over: Record<string, unknown> = {}) => ({
  token: "a".repeat(43), method: "MAIL_IN", name: "Sam Seller", email: "sam@example.com", phone: "", imei: "356938035643809",
  payoutMethod: "VENMO", payoutHandle: "@sam", attest: Object.fromEntries(ATTESTATIONS.map(([k]) => [k, true])), idem: "x".repeat(20),
  address: { street1: "123 Main St", street2: "", city: "Ogden", state: "UT", zip: "84401" }, ...over,
});

test("mail-in needs the address for the label; same-day doesn't", () => {
  assert.ok(acceptSchema.safeParse(accept()).success);
  const missing = acceptSchema.safeParse(accept({ address: undefined }));
  assert.ok(!missing.success);
  assert.equal(missing.error!.flatten().fieldErrors.address?.[0], "Add the address you'll mail it from");
  assert.ok(acceptSchema.safeParse(accept({ method: "DROPOFF", address: undefined })).success);
  const bad = acceptSchema.safeParse(accept({ address: { street1: "123 Main St", city: "Ogden", state: "ZZ", zip: "84401" } }));
  assert.ok(!bad.success);
  assert.ok(!shipAddressSchema.safeParse({ street1: "1 A St", city: "Ogden", state: "UT", zip: "1234" }).success);
});

test("the order email carries the label when it was made straight away", () => {
  const base = { name: "Sam Seller", txnRef: "TX-AAAA-BBBB", model: "iPhone 15", method: "MAIL_IN" as const, amountCents: 30400, trackUrl: "https://sourbuy.com/track/x" };
  const withLabel = orderAccepted({ ...base, label: { url: "https://labels.example/l.pdf", tracking: "9205590164917312751089" } });
  assert.match(withLabel.text, /Your prepaid USPS label is ready \(tracking 9205590164917312751089\)/);
  assert.match(withLabel.text, /Print your USPS label: https:\/\/labels\.example\/l\.pdf/);
  assert.equal((withLabel.html.match(/display:inline-block/g) ?? []).length, 2, "two buttons: print + track");
  assert.doesNotMatch(withLabel.text, /we'll email you a prepaid/);
  const without = orderAccepted(base);
  assert.match(without.text, /we'll email you a prepaid shipping label/);
  assert.equal((without.html.match(/display:inline-block/g) ?? []).length, 1);
});

test("webhooks are kept out of the bot guard, and the migration locks the labels table down", () => {
  const mw = readFileSync(new URL("../middleware.ts", import.meta.url), "utf8");
  assert.match(mw, /api\/photos\|api\/hooks\|/);
  const sql = readFileSync(new URL("../supabase/migrations/0009_shipping_labels.sql", import.meta.url), "utf8");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on app\.shipping_labels from anon, authenticated/);
  assert.match(sql, /one_live_label_per_buyback/);
});
