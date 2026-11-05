import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GALAXY_MODELS, colorName, galaxySkus } from "../data/samsung";
import { buildSamsungSql } from "../scripts/build-samsung";
import { matchModels } from "../lib/search";
import { buildMatcher } from "../lib/market/match";
import { formulaValue } from "../lib/market/formula";
import { DEFAULT_FORMULA_SETTINGS, formulaFor } from "../lib/market/settings";
import { prepSteps } from "../lib/accept-copy";

const SIZES = [64, 128, 256, 512, 1024, 2048];

test("galaxy catalog: S21–S26, unique slugs, real sizes, prices rise with storage", () => {
  const slugs = GALAXY_MODELS.map((m) => m.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const gen of ["S21", "S22", "S23", "S24", "S25", "S26"]) assert.ok(GALAXY_MODELS.some((m) => m.generation === gen), gen);
  for (const m of GALAXY_MODELS) {
    assert.match(m.releaseDate, /^20(2[1-6])-\d{2}-\d{2}$/, m.slug);
    assert.ok(m.sources.length > 0, `${m.slug} has a source`);
    assert.ok(m.colors.length > 0, `${m.slug} has colors`);
    assert.equal(new Set(m.colors.map(colorName)).size, m.colors.length, `${m.slug} duplicate color`);
    const gbs = m.storage.map((s) => s.gb);
    assert.ok(gbs.every((g) => SIZES.includes(g)), m.slug);
    assert.deepEqual(gbs, [...gbs].sort((a, b) => a - b), `${m.slug} tiers in order`);
    assert.ok(m.storage[0].launchMsrpCents !== null, `${m.slug} base price known`);
    const known = m.storage.filter((s) => s.launchMsrpCents !== null).map((s) => s.launchMsrpCents!);
    for (let i = 1; i < known.length; i++) assert.ok(known[i] > known[i - 1], `${m.slug} prices rise`);
    for (const s of m.storage) if (s.launchMsrpCents === null) assert.equal(s.msrpVerification, "UNKNOWN", `${m.slug} ${s.gb} unknown is marked UNKNOWN`);
  }
});

test("galaxy SKUs: unique codes, no combinations that didn't exist", () => {
  const skus = galaxySkus();
  assert.equal(new Set(skus.map((k) => k.code)).size, skus.length);
  const silver = skus.filter((k) => k.slug === "galaxy-s21-ultra" && k.color === "Phantom Silver").map((k) => k.gb);
  assert.deepEqual(silver, [128], "S21 Ultra Phantom Silver was 128GB only");
  assert.ok(skus.every((k) => k.code.startsWith("SAM-")));
  assert.ok(skus.some((k) => k.code === "SAM-S24U-512-TITANIUMVIOLET"));
});

test("migration 0007 is exactly what the data generates (no drift, no hand edits)", () => {
  const committed = readFileSync(new URL("../supabase/migrations/0007_samsung_galaxy.sql", import.meta.url), "utf8");
  assert.equal(committed, buildSamsungSql());
});

test("search: brand words and 'S24+' work", () => {
  const cat = [
    { slug: "iphone-16", name: "iPhone 16", storage: [128], manufacturer: "apple" },
    ...GALAXY_MODELS.map((m) => ({ slug: m.slug, name: m.name, storage: m.storage.map((s) => s.gb), manufacturer: "samsung" })),
  ];
  const names = (q: string) => matchModels(cat, q).map((m) => m.name);
  assert.equal(names("samsung s24")[0], "Galaxy S24");
  assert.equal(names("S24+")[0], "Galaxy S24+");
  assert.equal(names("galaxy s25 edge")[0], "Galaxy S25 Edge");
  assert.ok(names("s23 fe").includes("Galaxy S23 FE"));
  assert.ok(!names("samsung").includes("iPhone 16"));
  assert.deepEqual(names("iphone 16"), ["iPhone 16"]);
});

test("price sources: Galaxy names match the right model", () => {
  const match = buildMatcher(GALAXY_MODELS.map((m) => ({ modelId: m.slug, name: m.name, slug: m.slug, storages: m.storage.map((s) => ({ id: `${m.slug}-${s.gb}`, gb: s.gb })) })));
  assert.equal(match("Samsung Galaxy S24 Ultra 512GB Unlocked")?.modelId, "galaxy-s24-ultra");
  assert.equal(match("Galaxy S24+ 256GB")?.modelId, "galaxy-s24-plus");
  assert.equal(match("Galaxy S24 Plus")?.modelId, "galaxy-s24-plus");
  assert.equal(match("Galaxy S24 128GB")?.modelId, "galaxy-s24");
  assert.equal(match("Galaxy S25 Edge")?.modelId, "galaxy-s25-edge");
  assert.equal(match("Galaxy S21 FE 5G")?.modelId, "galaxy-s21-fe");
  assert.equal(match("Galaxy Z Fold 6"), null);
});

test("Galaxy estimate: cheaper than an iPhone of the same price and age, never above launch", () => {
  const today = new Date("2026-11-05T12:00:00Z");
  const s24u = GALAXY_MODELS.find((m) => m.slug === "galaxy-s24-ultra")!;
  const tiers = s24u.storage.map((s) => ({ gb: s.gb, launchMsrpCents: s.launchMsrpCents }));
  const release = new Date(`${s24u.releaseDate}T00:00:00Z`);
  const galaxy = formulaValue(formulaFor(DEFAULT_FORMULA_SETTINGS, "samsung"), release, tiers, 256, today)!;
  const asIphone = formulaValue(formulaFor(DEFAULT_FORMULA_SETTINGS, "apple"), release, tiers, 256, today)!;
  assert.ok(galaxy < asIphone && galaxy > 0 && galaxy < 129_999, `${galaxy} vs ${asIphone}`);
});

test("get-it-ready steps match the phone", () => {
  assert.match(prepSteps("Galaxy S24 Ultra"), /Google and Samsung accounts/);
  assert.match(prepSteps("iPhone 15 Pro"), /Find My/);
  assert.match(prepSteps(null), /Find My/);
});
