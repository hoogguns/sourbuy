import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GALAXY_TABS, IPADS, TABLETS, tabletSkus } from "../data/tablets";
import { galaxySkus } from "../data/samsung";
import { buildTabletsSql } from "../scripts/build-tablets";
import { matchModels } from "../lib/search";
import { formulaValue } from "../lib/market/formula";
import { DEFAULT_FORMULA_SETTINGS, formulaFor } from "../lib/market/settings";

const SIZES = [16, 32, 64, 128, 256, 512, 1024, 2048];

test("tablets: unique slugs, real sizes, prices rise with storage, unknowns marked unknown", () => {
  const slugs = TABLETS.map((m) => m.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const m of TABLETS) {
    if (m.releaseDate === null) assert.equal(m.releaseVerification, "UNKNOWN", `${m.slug} missing date is marked UNKNOWN`);
    else assert.match(m.releaseDate, /^202[2-6]-\d{2}-\d{2}$/, `${m.slug} released 2022 or later`);
    assert.ok(m.sources.length > 0, `${m.slug} has a source`);
    assert.ok(m.colors.length > 0 && new Set(m.colors).size === m.colors.length, `${m.slug} colors`);
    const gbs = m.storage.map((s) => s.gb);
    assert.ok(gbs.every((g) => SIZES.includes(g)), m.slug);
    assert.deepEqual(gbs, [...new Set(gbs)].sort((a, b) => a - b), `${m.slug} tiers in order, no repeats`);
    const known = m.storage.filter((s) => s.launchMsrpCents !== null).map((s) => s.launchMsrpCents!);
    for (let i = 1; i < known.length; i++) assert.ok(known[i] > known[i - 1], `${m.slug} prices rise`);
    for (const s of m.storage) if (s.launchMsrpCents === null) assert.equal(s.msrpVerification, "UNKNOWN", `${m.slug} ${s.gb}`);
    assert.ok(m.name.startsWith(m.family) && m.name !== m.family, `${m.slug} name says which version it is`);
  }
});

test("tablets: every iPad comes as Wi-Fi and Wi-Fi + Cellular, with Apple's fixed cellular premium", () => {
  const families = new Map<string, typeof IPADS>();
  for (const m of IPADS) families.set(m.family, [...(families.get(m.family) ?? []), m]);
  for (const [family, rows] of families) {
    assert.deepEqual(rows.map((r) => r.connectivity).sort(), ["CELLULAR", "WIFI"], family);
    const [wifi, cell] = [rows.find((r) => r.connectivity === "WIFI")!, rows.find((r) => r.connectivity === "CELLULAR")!];
    assert.deepEqual(cell.storage.map((s) => s.gb), wifi.storage.map((s) => s.gb), `${family} same sizes`);
    const premium = family.startsWith("iPad Pro") ? 20_000 : 15_000;
    wifi.storage.forEach((w, i) => {
      const c = cell.storage[i];
      if (w.launchMsrpCents !== null && c.launchMsrpCents !== null) assert.equal(c.launchMsrpCents - w.launchMsrpCents, premium, `${family} ${w.gb}GB`);
    });
    assert.equal(wifi.biometrics, family.startsWith("iPad Pro") ? "FACE_ID" : "TOUCH_ID", family);
  }
  // Every iPad line and screen size from 2022 on.
  for (const f of ["iPad (10th generation)", "iPad (A16)", "iPad mini (A17 Pro)", "iPad mini (A20 Pro)", "iPad Air (5th generation)",
    "iPad Air 11-inch (M2)", "iPad Air 13-inch (M2)", "iPad Air 11-inch (M3)", "iPad Air 13-inch (M3)", "iPad Air 11-inch (M4)", "iPad Air 13-inch (M4)",
    "iPad Pro 11-inch (4th generation)", "iPad Pro 12.9-inch (6th generation)", "iPad Pro 11-inch (M4)", "iPad Pro 13-inch (M4)",
    "iPad Pro 11-inch (M5)", "iPad Pro 13-inch (M5)"]) assert.ok(families.has(f), f);
});

test("tablets: Galaxy Tabs cover every size Samsung sold in the US since 2022", () => {
  const sizes = new Set(GALAXY_TABS.map((m) => m.screenInches));
  for (const inches of [10.4, 10.5, 10.9, 11, 12.4, 12.6, 13.1, 14.6]) assert.ok(sizes.has(inches), `${inches}-inch`);
  for (const line of ["Galaxy Tab S8", "Galaxy Tab S9", "Galaxy Tab S10", "Galaxy Tab S11", "Galaxy Tab S12", "Galaxy Tab A", "Galaxy Tab S6 Lite"])
    assert.ok(GALAXY_TABS.some((m) => m.generation === line), line);
  // A family never has two versions with the same connectivity.
  const seen = new Set(GALAXY_TABS.map((m) => `${m.family}|${m.connectivity}`));
  assert.equal(seen.size, GALAXY_TABS.length);
});

test("tablet SKUs: unique codes that can't collide with phone SKUs", () => {
  const skus = tabletSkus();
  const codes = new Set(skus.map((k) => k.code));
  assert.equal(codes.size, skus.length);
  for (const k of galaxySkus()) assert.ok(!codes.has(k.code), k.code);
  assert.ok(skus.some((k) => k.code === "APL-IPADAIR11M3WIFI-128-BLUE"));
  assert.ok(skus.some((k) => k.code === "SAM-GALAXYTABS9PLUS5G-256-GRAPHITE"));
  assert.ok(skus.every((k) => /^(APL|SAM)-[A-Z0-9]+-\d+-[A-Z0-9]+$/.test(k.code)));
});

test("migration 0012 is exactly what the data generates (no drift, no hand edits)", () => {
  const committed = readFileSync(new URL("../supabase/migrations/0012_tablets.sql", import.meta.url), "utf8");
  assert.equal(committed, buildTabletsSql());
});

test("tablet estimates use the tablet numbers and lean under launch price", () => {
  const today = new Date("2026-11-16T12:00:00Z");
  const est = (slug: string, gb: number) => {
    const m = TABLETS.find((x) => x.slug === slug)!;
    const p = formulaFor(DEFAULT_FORMULA_SETTINGS, `${m.manufacturer}-tablet`);
    return formulaValue(p, m.releaseDate ? new Date(`${m.releaseDate}T12:00:00Z`) : null, m.storage, gb, today);
  };
  assert.notDeepEqual(formulaFor(DEFAULT_FORMULA_SETTINGS, "apple-tablet"), DEFAULT_FORMULA_SETTINGS.default);
  const air = est("ipad-air-11-m3-wifi", 128)!;
  assert.ok(air > 30_000 && air < 59_900, `iPad Air M3 128GB ${air}`);
  const fe = est("galaxy-tab-s9-fe-wifi", 128)!;
  assert.ok(fe > 10_000 && fe < 44_999, `Tab S9 FE 128GB ${fe}`);
  assert.equal(est("galaxy-tab-s6-lite-2022-wifi", 64), null, "no date, no price: no estimate");
  assert.equal(est("ipad-mini-a20-pro-wifi", 256), null, "unknown tier price: no estimate");
});

test("search finds tablets by family and size, and phone searches stay phones", () => {
  const cat = [
    { slug: "iphone-16-pro", name: "iPhone 16 Pro", storage: [128], manufacturer: "apple" },
    ...TABLETS.map((m) => ({ slug: m.slug, name: m.name, storage: m.storage.map((s) => s.gb), manufacturer: m.manufacturer })),
  ];
  const names = (q: string) => matchModels(cat, q).map((m) => m.name);
  assert.ok(names("ipad air 11 m3").includes("iPad Air 11-inch (M3) Wi-Fi"));
  assert.ok(names("tab s9 fe").includes("Galaxy Tab S9 FE Wi-Fi"));
  assert.deepEqual(names("16 pro"), ["iPhone 16 Pro"]);
});
