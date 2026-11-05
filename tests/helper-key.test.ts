import { test } from "node:test";
import assert from "node:assert/strict";
import { HELPER_COOKIE, HELPER_HEADER, checkHelperKey, helperKeyFrom, isRevoked, mintHelperKey, rebuildHelperKey } from "../lib/helper-key";

const SECRET = "a".repeat(64);
const DAY = 86_400_000;
const headers = (h: Record<string, string>) => new Headers(h);

test("helper keys: a minted key checks out until it expires", () => {
  const now = Date.UTC(2026, 10, 5, 19, 0);
  const { key, id, expiresAt } = mintHelperKey(SECRET, 7, now);
  assert.match(key, /^sbk_[0-9a-f]{8}_\d{5,6}_[A-Za-z0-9_-]{32}$/);
  assert.deepEqual(checkHelperKey(key, SECRET, now), { id, expiresAt });
  assert.ok(checkHelperKey(key, SECRET, expiresAt.getTime() - 1), "still good just before expiry");
  assert.equal(checkHelperKey(key, SECRET, expiresAt.getTime()), null, "dead at expiry");
  assert.ok(expiresAt.getTime() - now > 6 * DAY && expiresAt.getTime() - now <= 7 * DAY);
});

test("helper keys: forged, tampered, re-dated or foreign keys fail", () => {
  const now = Date.UTC(2026, 10, 5);
  const { key } = mintHelperKey(SECRET, 7, now);
  const [, id, day, sig] = /^sbk_([0-9a-f]{8})_(\d+)_(.{32})$/.exec(key)!;
  assert.equal(checkHelperKey(key, "b".repeat(64), now), null, "signed with another secret");
  assert.equal(checkHelperKey(key.slice(0, -1) + (key.endsWith("A") ? "B" : "A"), SECRET, now), null, "signature changed");
  assert.equal(checkHelperKey(`sbk_${id}_${Number(day) + 365}_${sig}`, SECRET, now), null, "expiry pushed out");
  assert.equal(checkHelperKey(`sbk_deadbeef_${day}_${sig}`, SECRET, now), null, "someone else's id");
  for (const junk of ["", "sbk_", "sbk_12345678_99999_short", "Bearer x", `${key} extra`]) assert.equal(checkHelperKey(junk, SECRET, now), null, junk);
  assert.equal(checkHelperKey(key, null, now), null, "no secret configured: feature off");
});

test("helper keys: admin can show a key again from its record", () => {
  const { key, id, expiresAt } = mintHelperKey(SECRET, 30);
  assert.equal(rebuildHelperKey(SECRET, id, expiresAt.toISOString()), key);
});

test("helper keys: lifetimes are clamped to 1–365 days", () => {
  const now = Date.UTC(2026, 0, 1);
  assert.ok(mintHelperKey(SECRET, 0, now).expiresAt.getTime() - now <= DAY);
  assert.ok(mintHelperKey(SECRET, 5000, now).expiresAt.getTime() - now <= 365 * DAY);
});

test("helper keys: read from the header first, then the cookie", () => {
  assert.equal(helperKeyFrom(headers({ [HELPER_HEADER]: "sbk_h" , cookie: `${HELPER_COOKIE}=sbk_c` })), "sbk_h");
  assert.equal(helperKeyFrom(headers({ cookie: `a=1; ${HELPER_COOKIE}=sbk_c; b=2` })), "sbk_c");
  assert.equal(helperKeyFrom(headers({ cookie: `x${HELPER_COOKIE}=nope` })), null, "cookie name must match exactly");
  assert.equal(helperKeyFrom(headers({ cookie: `${HELPER_COOKIE}=%E0%A4%A` })), null, "bad encoding is ignored");
  assert.equal(helperKeyFrom(headers({})), null);
});

test("helper keys: revoked ids are recognised", () => {
  const records = [
    { id: "aaaa1111", label: "Claude", kind: "assistant" as const, createdAt: "", expiresAt: "", revokedAt: "2026-11-05T00:00:00Z" },
    { id: "bbbb2222", label: "Phone", kind: "device" as const, createdAt: "", expiresAt: "", revokedAt: null },
  ];
  assert.equal(isRevoked(records, "aaaa1111"), true);
  assert.equal(isRevoked(records, "bbbb2222"), false);
  assert.equal(isRevoked(null, "aaaa1111"), false);
});
