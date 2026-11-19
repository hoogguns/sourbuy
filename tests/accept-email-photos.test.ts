import { test } from "node:test";
import assert from "node:assert/strict";
import { ATTESTATIONS, acceptSchema } from "../lib/validation";
import { adminAlert, challengeReply, orderAccepted, statusChanged } from "../lib/email-templates";
import { PHOTO_KINDS, isPhotoKind, sniffImage } from "../lib/photo-kinds";

const good = {
  token: "a".repeat(43), method: "MAIL_IN", name: "Pat Seller", email: "pat@example.com", phone: "", imei: "490154203237518",
  payoutMethod: "VENMO", payoutHandle: "@pat", idem: "k".repeat(32),
  attest: Object.fromEntries(ATTESTATIONS.map(([k]) => [k, true])),
  address: { street1: "123 Main St", city: "Ogden", state: "UT", zip: "84401" }, // mail-in: goes on the USPS label
};

test("accepting requires every ownership / lost-stolen / financing / Activation Lock box", () => {
  assert.equal(acceptSchema.safeParse(good).success, true);
  for (const [k] of ATTESTATIONS) {
    const r = acceptSchema.safeParse({ ...good, attest: { ...good.attest, [k]: false } });
    assert.equal(r.success, false, `${k} unticked must fail`);
  }
});

test("payout handles are emails, phones or usernames — never something that looks like an account number", () => {
  for (const ok of ["@pat", "pat@example.com", "801-555-0123", "(801) 555 0123", "+1 801 555 0123"])
    assert.equal(acceptSchema.safeParse({ ...good, payoutHandle: ok }).success, true, ok);
  for (const bad of ["123456789", "000123456789", "4111 1111 1111 1111", "12"])
    assert.equal(acceptSchema.safeParse({ ...good, payoutHandle: bad }).success, false, bad);
});

test("accept rejects junk tokens and bad emails", () => {
  assert.equal(acceptSchema.safeParse({ ...good, token: "short" }).success, false);
  assert.equal(acceptSchema.safeParse({ ...good, email: "nope" }).success, false);
  assert.equal(acceptSchema.safeParse({ ...good, method: "TELEPORT" }).success, false);
});

test("emails escape customer-supplied text and keep links out of admin alerts", () => {
  const m = orderAccepted({ name: "<script>x</script> Lee", txnRef: "TX-AAAA-BBBB", model: "iPhone 15", method: "MAIL_IN", amountCents: 41000, trackUrl: "https://sourbuy.com/track/abc" });
  assert.ok(!m.html.includes("<script>"));
  assert.ok(m.html.includes("&lt;script&gt;"));
  assert.match(m.subject, /\$410/);
  assert.match(m.text, /prepaid shipping label/);
  assert.match(m.text, /https:\/\/sourbuy\.com\/track\/abc/);

  const s = statusChanged({ txnRef: "TX-1", statusLabel: "Device received", note: "Looks great & clean" });
  assert.ok(s.html.includes("Looks great &amp; clean"));

  assert.match(challengeReply({ ticketRef: "CH-1", decision: "APPROVED", revisedCents: 45000 }).text, /\$450/);
  assert.match(challengeReply({ ticketRef: "CH-1", decision: "DECLINED", response: "Theirs is store credit." }).text, /store credit/);

  const a = adminAlert({ title: "New buyback TX-1", preview: "iPhone 15 · mail-in · $410", url: "https://sourbuy.com/admin/orders/buyback/TX-1" });
  assert.match(a.subject, /^\[Sour Buy\]/);
  assert.ok(!/@/.test(a.text.replace("https://sourbuy.com", "")), "no contact details in admin alerts");
});

test("photos are identified by their bytes, not their name", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
  const heic = new Uint8Array([0, 0, 0, 0x18, ...new TextEncoder().encode("ftypheic")]);
  const html = new TextEncoder().encode("<html><body>hi</body></html>");
  assert.equal(sniffImage(jpeg), "jpeg");
  assert.equal(sniffImage(png), "png");
  assert.equal(sniffImage(webp), "webp");
  assert.equal(sniffImage(heic), "heic");
  assert.equal(sniffImage(html), null);
  assert.equal(sniffImage(new Uint8Array(3)), null);
  for (const [k] of PHOTO_KINDS) assert.ok(isPhotoKind(k));
  assert.equal(isPhotoKind("INSPECTION"), false, "customers can't upload inspection photos");
});
