import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONSENT, browserFamily, deviceType, effectiveConsent, parseConsent, redactPath, referrerHost, utmFrom } from "../lib/telemetry";

test("redactPath keeps paths, strips queries and secret tokens, skips private areas", () => {
  assert.equal(redactPath("/sell?model=iphone-15"), "/sell");
  assert.equal(redactPath("/quote/Zx8f3kQ1mN0pL2rT5vW7yA9bC4dE6gH"), "/quote/[token]");
  assert.equal(redactPath("/track/abcdefghijklmnopqrstuvwxyz012345/x"), "/track/[token]/x");
  assert.equal(redactPath("/how-we-price-damage"), "/how-we-price-damage");
  for (const p of ["/admin", "/admin/quotes", "/account", "/auth/callback?code=1", "/api/t"]) assert.equal(redactPath(p), null, p);
});

test("privacy-choices cookie parsing", () => {
  assert.deepEqual(parseConsent("a1m0"), { analytics: true, messaging: false });
  assert.deepEqual(parseConsent("a0m1"), { analytics: false, messaging: true });
  for (const bad of ["", null, undefined, "a1", "yes", "a2m1"]) assert.equal(parseConsent(bad as string), null);
});

test("everyone is included until they choose otherwise, and their choice always wins", () => {
  assert.deepEqual(DEFAULT_CONSENT, { analytics: true, messaging: true });
  for (const none of [undefined, null, "", "garbage"]) assert.deepEqual(effectiveConsent(none), { analytics: true, messaging: true }, String(none));
  assert.deepEqual(effectiveConsent("a0m0"), { analytics: false, messaging: false });
  assert.deepEqual(effectiveConsent("a1m0"), { analytics: true, messaging: false });
  assert.deepEqual(effectiveConsent("a0m1"), { analytics: false, messaging: true });
});

test("coarse device, browser, referrer and UTM only", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  assert.equal(deviceType(iphone), "mobile");
  assert.equal(browserFamily(iphone), "Safari");
  assert.equal(deviceType("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)"), "tablet");
  assert.equal(browserFamily("Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36 Edg/130.0"), "Edge");
  assert.equal(referrerHost("https://www.google.com/search?q=sell+iphone", "sourbuy.com"), "www.google.com");
  assert.equal(referrerHost("https://sourbuy.com/sell", "sourbuy.com"), null);
  assert.deepEqual(utmFrom("/?utm_source=nextdoor&utm_campaign=launch&email=x@y.z"), { utm_source: "nextdoor", utm_campaign: "launch" });
});
