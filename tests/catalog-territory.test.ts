import { test } from "node:test";
import assert from "node:assert/strict";
import { MODELS, RESALE_OBSERVATIONS } from "../data/catalog";
import { TERRITORIES } from "../data/territories";
import { buildSkus } from "../scripts/build-seed";
import { checkEligibility, normalizeZip, type Territory } from "../lib/territory";

const VALID_GB = new Set([64, 128, 256, 512, 1024, 2048]);

test("catalog: unique slugs, valid storage tiers, no duplicate colors", () => {
  const slugs = new Set<string>();
  for (const m of MODELS) {
    assert.ok(!slugs.has(m.slug), `duplicate slug ${m.slug}`);
    slugs.add(m.slug);
    const gbs = m.storage.map((s) => s.gb);
    assert.equal(new Set(gbs).size, gbs.length, `${m.slug} duplicate storage`);
    for (const gb of gbs) assert.ok(VALID_GB.has(gb), `${m.slug} odd capacity ${gb}`);
    assert.equal(new Set(m.colors).size, m.colors.length, `${m.slug} duplicate color`);
    // prices increase with storage when known
    const known = m.storage.filter((s) => s.launchMsrpUsd !== null).sort((a, b) => a.gb - b.gb);
    for (let i = 1; i < known.length; i++) assert.ok(known[i].launchMsrpUsd! > known[i - 1].launchMsrpUsd!, `${m.slug} MSRP not increasing`);
    assert.ok(m.sources.length > 0, `${m.slug} has no source`);
  }
});

test("catalog: covers every Swappa-listed iPhone (11 → 18, SE, e, Air, Duo)", () => {
  assert.equal(MODELS.length, 34);
  for (const s of ["iphone-duo", "iphone-18-pro", "iphone-17e", "iphone-air", "iphone-se-2", "iphone-11"]) assert.ok(MODELS.some((m) => m.slug === s));
  assert.ok(!MODELS.some((m) => m.slug === "iphone-18"), "base iPhone 18 is not released; must not be invented");
});

test("SKUs: one per real storage × color, none for models with unknown colors", () => {
  const skus = buildSkus();
  const codes = new Set(skus.map((s) => s.code));
  assert.equal(codes.size, skus.length, "SKU codes unique");
  const expected = MODELS.reduce((n, m) => n + m.storage.length * m.colors.length, 0);
  assert.equal(skus.length, expected);
  // 18 Pro colors are now Apple-verified, so it has exactly 4 storage × 4 color SKUs
  assert.equal(skus.filter((s) => s.modelSlug === "iphone-18-pro").length, 16);
  assert.equal(skus.length, 475);
  // invalid combination: iPhone 15 Pro Max never shipped 128GB
  assert.ok(!skus.some((s) => s.modelSlug === "iphone-15-pro-max" && s.gb === 128));
  assert.ok(!skus.some((s) => s.modelSlug === "iphone-17" && s.gb === 128));
});

test("resale observations reference real models and storage tiers", () => {
  for (const o of RESALE_OBSERVATIONS) {
    const m = MODELS.find((x) => x.slug === o.modelSlug);
    assert.ok(m, o.modelSlug);
    if (o.storageGb) assert.ok(m!.storage.some((s) => s.gb === o.storageGb), `${o.modelSlug} ${o.storageGb}`);
    assert.ok(o.url.startsWith("https://swappa.com/prices/"));
  }
});

const territories: Territory[] = TERRITORIES.map((t) => ({
  id: t.slug, name: t.name, enabled: true, bookingOpen: false, zips: t.zips.map(([zip, city]) => ({ zip, city })),
}));

test("ZIP validation", () => {
  assert.equal(normalizeZip("84401"), "84401");
  assert.equal(normalizeZip(" 84401-1234 "), "84401");
  for (const bad of ["8440", "844011", "abcde", "", "00000", "84 401"]) assert.equal(normalizeZip(bad), null, bad);
});

test("territory eligibility: listed ZIPs only, disabled territories excluded", () => {
  const ogden = checkEligibility("84401", territories);
  assert.ok(ogden.valid && ogden.sameDayEligible && ogden.city === "Ogden");
  const nyc = checkEligibility("10001", territories);
  assert.ok(nyc.valid && !nyc.sameDayEligible);
  // Between Logan and Provo geographically, but not on the approved list
  const unlisted = checkEligibility("84050", territories); // Morgan
  assert.ok(unlisted.valid && !unlisted.sameDayEligible);
  const off = territories.map((t) => ({ ...t, enabled: t.id !== "weber-davis" }));
  const ogdenOff = checkEligibility("84401", off);
  assert.ok(ogdenOff.valid && !ogdenOff.sameDayEligible);
  assert.equal(checkEligibility("nope", territories).valid, false);
});

test("territories: no ZIP listed twice", () => {
  const all = TERRITORIES.flatMap((t) => t.zips.map(([z]) => z));
  assert.equal(new Set(all).size, all.length);
});
