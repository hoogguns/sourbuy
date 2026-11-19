import { test } from "node:test";
import assert from "node:assert/strict";
import { batchIdFromLinks, centsToValue, isDefiniteRefusal, maskReceiver, mentionsDuplicate, payoutStatusFrom, senderBatchId, toRecipient, valueToCents } from "../lib/payments/core";

test("what the seller typed becomes PayPal's recipient fields", () => {
  assert.deepEqual(toRecipient("VENMO", "@Sam-Seller_1"), { wallet: "VENMO", recipientType: "USER_HANDLE", receiver: "Sam-Seller_1" });
  assert.deepEqual(toRecipient("VENMO", "(801) 555-0123"), { wallet: "VENMO", recipientType: "PHONE", receiver: "8015550123" });
  assert.deepEqual(toRecipient("VENMO", "+1 801 555 0123"), { wallet: "VENMO", recipientType: "PHONE", receiver: "8015550123" });
  assert.deepEqual(toRecipient("PAYPAL", "Sam@Example.com"), { wallet: "PAYPAL", recipientType: "EMAIL", receiver: "sam@example.com" });
  assert.equal(toRecipient("PAYPAL", "@sam"), null, "PayPal can't pay a username");
  assert.equal(toRecipient("ZELLE", "sam@example.com"), null, "Zelle isn't PayPal");
  assert.equal(toRecipient("VENMO", "@x"), null, "too short for a Venmo username");
  assert.equal(toRecipient("VENMO", ""), null);
});

test("amounts are exact strings, never floats", () => {
  assert.equal(centsToValue(30400), "304.00");
  assert.equal(centsToValue(5), "0.05");
  assert.equal(centsToValue(123456), "1234.56");
  assert.throws(() => centsToValue(0));
  assert.throws(() => centsToValue(10.5));
});

test("one batch id per order attempt (PayPal pays a batch id once)", () => {
  assert.equal(senderBatchId("TX-AAAA-BBBB", 1), "SB-TX-AAAA-BBBB-1");
  assert.notEqual(senderBatchId("TX-AAAA-BBBB", 1), senderBatchId("TX-AAAA-BBBB", 2));
});

test("only SUCCESS counts as paid", () => {
  assert.equal(payoutStatusFrom("SUCCESS"), "CONFIRMED");
  for (const s of ["PENDING", "UNCLAIMED", "ONHOLD"]) assert.equal(payoutStatusFrom(s), "PROCESSING", s);
  for (const s of ["RETURNED", "REFUNDED", "REVERSED"]) assert.equal(payoutStatusFrom(s), "CANCELLED", s);
  for (const s of ["FAILED", "BLOCKED", "SOMETHING_NEW"]) assert.equal(payoutStatusFrom(s), "FAILED", s);
});

test("PayPal amounts come back to exact cents", () => {
  assert.equal(valueToCents("300.00"), 30000);
  assert.equal(valueToCents("0.5"), 50);
  assert.equal(valueToCents("1234"), 123400);
  for (const bad of ["", "1.234", "-1.00", "1e3", " 1.00", null, 300]) assert.equal(valueToCents(bad), null, String(bad));
});

test("only a clear refusal allows a fresh attempt; anything unclear keeps the same batch id", () => {
  for (const s of [400, 401, 403, 404, 422]) assert.equal(isDefiniteRefusal(s), true, String(s));
  for (const s of [null, 408, 409, 429, 500, 502, 503]) assert.equal(isDefiniteRefusal(s), false, String(s));
});

test("a duplicate batch refusal hands back the batch PayPal already has", () => {
  assert.equal(batchIdFromLinks([{ href: "https://api-m.paypal.com/v1/payments/payouts/5UXD2E8A7EBQJ", rel: "self" }]), "5UXD2E8A7EBQJ");
  assert.equal(batchIdFromLinks([{ href: "https://api-m.paypal.com/v1/payments/payouts-item/8AELMXH8UB2P8" }]), null, "an item link isn't a batch");
  assert.equal(batchIdFromLinks(undefined), null);
  assert.equal(mentionsDuplicate("USER_BUSINESS_ERROR · Batch with given sender_batch_id already exists"), true);
  assert.equal(mentionsDuplicate("VALIDATION_ERROR · items: REQUIRED"), false);
});

test("lists show only a hint of who was paid", () => {
  assert.equal(maskReceiver("sam@example.com"), "sa…@example.com");
  assert.equal(maskReceiver("8015550123"), "…0123");
  assert.equal(maskReceiver("sam-seller"), "sam…");
  assert.equal(maskReceiver(null), "—");
});
