import { test } from "node:test";
import assert from "node:assert/strict";
import { matchModels } from "../lib/search";
import { safeNext } from "../lib/paths";
import { MODELS } from "../data/catalog";

const catalog = MODELS.map((m) => ({ slug: m.slug, name: m.name, storage: m.storage.map((s) => s.gb) }));
const names = (q: string) => matchModels(catalog, q).map((m) => m.name);

test("search: 'iPhone 16 p' finds 16 Pro, Pro Max and Plus, Pro before Pro Max", () => {
  const r = names("iPhone 16 p");
  assert.ok(r.includes("iPhone 16 Pro") && r.includes("iPhone 16 Pro Max") && r.includes("iPhone 16 Plus"), r.join());
  assert.ok(r.indexOf("iPhone 16 Pro") < r.indexOf("iPhone 16 Pro Max"));
  assert.ok(!r.includes("iPhone 15 Pro"));
});

test("search: compact and brand-prefixed queries", () => {
  assert.equal(names("16pro")[0], "iPhone 16 Pro");
  assert.ok(names("apple iphone 16e").includes("iPhone 16e"));
  assert.ok(names("pro max 15").includes("iPhone 15 Pro Max"));
  assert.ok(names("se 3rd").includes("iPhone SE (3rd generation)"));
  assert.deepEqual(names("   "), []);
  assert.deepEqual(names("galaxy"), []);
});

test("safeNext blocks open redirects", () => {
  assert.equal(safeNext("/account"), "/account");
  assert.equal(safeNext("/quote/abc?x=1"), "/quote/abc?x=1");
  for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "evil", "", null, "/ok\r\nSet-Cookie: x"]) assert.equal(safeNext(bad), "/account", String(bad));
});

test("publicOrigin never leaks the internal proxy address", async () => {
  const { publicOrigin } = await import("../lib/paths");
  const internal = (h: Record<string, string> = {}) => new Request("http://localhost:10000/auth/callback?code=x", { headers: h });
  const saved = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = "https://sourbuy-c02z.onrender.com/";
  assert.equal(publicOrigin(internal({ "x-forwarded-host": "evil.test" })), "https://sourbuy-c02z.onrender.com");
  delete process.env.NEXT_PUBLIC_SITE_URL;
  assert.equal(publicOrigin(internal({ "x-forwarded-host": "sourbuy-c02z.onrender.com", "x-forwarded-proto": "https" })), "https://sourbuy-c02z.onrender.com");
  assert.equal(publicOrigin(internal()), "http://localhost:10000");
  if (saved !== undefined) process.env.NEXT_PUBLIC_SITE_URL = saved;
});
