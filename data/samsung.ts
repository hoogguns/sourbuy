/**
 * Samsung Galaxy S21–S26 catalog (US models). Same rules as data/catalog.ts: every fact says how sure we are.
 *  - VERIFIED_PRIMARY    read from a Samsung-owned page (Samsung US Newsroom) on 2026-11-05
 *  - VERIFIED_SECONDARY  read from a reputable third-party report on 2026-11-05
 *  - NEEDS_REVIEW        product knowledge, not re-read this session → queued for admin confirmation
 *  - UNKNOWN             not established; left empty (a storage tier with no launch price gets no estimate)
 *
 * Samsung's US press releases give a starting price per model, not per storage tier, so the base tier is
 * usually primary and the upper tiers are flagged. Prices are cents ($799.99 = 79_999).
 * scripts/build-samsung.ts turns this into supabase/migrations/0007_samsung_galaxy.sql.
 */
import type { SourceRef, Verification } from "./catalog";

export interface GalaxyTier {
  gb: number;
  launchMsrpCents: number | null;
  msrpVerification: Verification;
}

/** A colour, optionally limited to some storage sizes (only where a source says so). */
export type GalaxyColor = string | { name: string; onlyGb: number[] };

export interface GalaxySeed {
  slug: string;
  name: string;
  generation: string;
  releaseDate: string;
  releaseVerification: Verification;
  discontinued: boolean | null;
  storageVerification: Verification;
  storage: GalaxyTier[];
  colorVerification: Verification;
  colors: GalaxyColor[];
  notes?: string;
  sources: SourceRef[];
}

const P = "VERIFIED_PRIMARY" as const;
const S = "VERIFIED_SECONDARY" as const;
const R = "NEEDS_REVIEW" as const;
const U = "UNKNOWN" as const;
const t = (gb: number, launchMsrpCents: number | null, msrpVerification: Verification): GalaxyTier => ({ gb, launchMsrpCents, msrpVerification });
const news = (name: string, path: string, verification: Verification = P): SourceRef => ({ name: `Samsung US Newsroom — ${name}`, url: `https://news.samsung.com/us/${path}/`, verification, accessed: "2026-11-05" });

const S21_ULTRA = news("Galaxy S21 Ultra", "samsung-galaxy-s21-ultra-unpacked-2021-ultimate-smartphone-experience-designed-epic");
const S21_FE = news("Meet S21 FE 5G", "meet-s21-fe-5g-flagship-smartphone-ces-2022");
const S22 = news("Galaxy S22 and S22+", "new-samsung-galaxy-s22-s22-deliver-revolutionary-camera-experiences-day-night");
const S22_ULTRA = news("Galaxy S22 Ultra", "samsung-galaxy-s22-ultra-offers-ultimate-most-premium-s-series-experience-yet");
const S22_ONLINE: SourceRef = { name: "Samsung Global Newsroom — Galaxy S22 series online exclusive colors", url: "https://news.samsung.com/global/introducing-the-galaxy-s22-series-online-exclusive-colors", verification: R, accessed: "2026-11-05" };
const S23 = news("Galaxy S23 series", "samsung-new-galaxy-s23-series-take-passions-further-designed-premium-experience-today-beyond-unpacked-2023");
const S23_FE = news("Galaxy S23 FE", "samsung-galaxy-s23-fe-galaxy-tab-s9-fe-galaxy-buds-fe-bring-standout-features-to-even-more-users");
const S24 = news("Galaxy S24 series", "enter-new-era-of-mobile-ai-samsung-galaxy-s24-series");
const S24_FE = news("Galaxy S24 FE", "galaxy-s24-series-expands-with-s24-fe-a-premium-experience-that-makes-full-galaxy-ai-capabilities-attainable-for-more-users");
const S25 = news("Galaxy S25 series", "samsung-galaxy-s25-series-sets-standard-of-ai-phone-true-ai-companion-unpacked2025");
const S25_EDGE = news("Galaxy S25 Edge", "meet-samsung-galaxy-s25-edge-engineering-marvel-of-new-slim-hardware-innovation");
const S25_FE = news("Galaxy S25 FE", "meet-samsung-galaxy-s25-fe-gateway-galaxy-ai-flagship-essentials");
const S26 = news("Galaxy S26 series now available", "samsung-galaxy-s26-series-galaxy-buds4-series-now-available-worldwide");
const S26_TIERS: SourceRef = { name: "PhoneArena — Galaxy S26, S26+, S26 Ultra official US prices", url: "https://www.phonearena.com/news/samsung-galaxy-s26-plus-ultra-price-hike-full-official-numbers_id178507", verification: S, accessed: "2026-11-05" };
const S26_FE: SourceRef = { name: "Samsung Global Newsroom — Galaxy S26 FE", url: "https://news.samsung.com/global/samsung-galaxy-s26-fe-delivering-the-latest-flagship-experience-focused-on-what-matters-most", verification: P, accessed: "2026-11-05" };
const S26_FE_US: SourceRef = { name: "Wireless Place — Galaxy S26 FE US prices", url: "https://www.wirelessplace.com/blogs/technology-and-gadget-news/samsung-galaxy-s26-fe-specs-price-where-to-buy", verification: S, accessed: "2026-11-05" };

const S24_COLORS = ["Onyx Black", "Marble Gray", "Cobalt Violet", "Amber Yellow", "Jade Green", "Sapphire Blue", "Sandstone Orange"];
const S25_COLORS = ["Navy", "Icyblue", "Mint", "Silver Shadow", "Blueblack", "Coralred", "Pinkgold"];
const S26_COLORS = ["Cobalt Violet", "White", "Black", "Sky Blue", "Pink Gold", "Silver Shadow"];

export const GALAXY_MODELS: GalaxySeed[] = [
  // ───── S21 (US release 2021-01-29)
  {
    slug: "galaxy-s21", name: "Galaxy S21", generation: "S21", releaseDate: "2021-01-29", releaseVerification: R, discontinued: true,
    storageVerification: R, storage: [t(128, 79_999, R), t(256, 84_999, R)],
    colorVerification: R, colors: ["Phantom Gray", "Phantom White", "Phantom Violet", "Phantom Pink"],
    notes: "Sold as Galaxy S21 5G. Samsung's US Ultra release gives the series date; S21/S21+ prices and colors are product knowledge.",
    sources: [S21_ULTRA],
  },
  {
    slug: "galaxy-s21-plus", name: "Galaxy S21+", generation: "S21", releaseDate: "2021-01-29", releaseVerification: R, discontinued: true,
    storageVerification: R, storage: [t(128, 99_999, R), t(256, 104_999, R)],
    colorVerification: R, colors: ["Phantom Black", "Phantom Silver", "Phantom Violet"],
    notes: "Sold as Galaxy S21+ 5G.",
    sources: [S21_ULTRA],
  },
  {
    slug: "galaxy-s21-ultra", name: "Galaxy S21 Ultra", generation: "S21", releaseDate: "2021-01-29", releaseVerification: P, discontinued: true,
    storageVerification: P, storage: [t(128, 119_999, P), t(256, 124_999, R), t(512, 137_999, R)],
    colorVerification: P,
    colors: [{ name: "Phantom Silver", onlyGb: [128] }, "Phantom Black", "Phantom Titanium", "Phantom Navy", "Phantom Brown"],
    notes: "Samsung US: Phantom Silver 128GB only; Phantom Black 128/256/512GB; Titanium, Navy, Brown Samsung.com-exclusive (tiers not stated).",
    sources: [S21_ULTRA],
  },
  {
    slug: "galaxy-s21-fe", name: "Galaxy S21 FE", generation: "S21", releaseDate: "2022-01-11", releaseVerification: R, discontinued: true,
    storageVerification: P, storage: [t(128, 69_999, R), t(256, 76_999, R)],
    colorVerification: P, colors: ["Olive", "Lavender", "White", "Graphite"],
    notes: "Sold as Galaxy S21 FE 5G. Samsung's page links 'Available January 11th, 2022'. Prices not stated by Samsung.",
    sources: [S21_FE],
  },
  // ───── S22 (US release 2022-02-25)
  {
    slug: "galaxy-s22", name: "Galaxy S22", generation: "S22", releaseDate: "2022-02-25", releaseVerification: P, discontinued: true,
    storageVerification: P, storage: [t(128, 79_999, P), t(256, 84_999, R)],
    colorVerification: R, colors: ["Phantom Black", "Phantom White", "Green", "Pink Gold", "Graphite", "Cream", "Sky Blue", "Violet"],
    notes: "First four colors from Samsung US; Graphite, Cream, Sky Blue, Violet were Samsung.com exclusives (confirm).",
    sources: [S22, S22_ONLINE],
  },
  {
    slug: "galaxy-s22-plus", name: "Galaxy S22+", generation: "S22", releaseDate: "2022-02-25", releaseVerification: P, discontinued: true,
    storageVerification: P, storage: [t(128, 99_999, P), t(256, 104_999, R)],
    colorVerification: R, colors: ["Phantom Black", "Phantom White", "Green", "Pink Gold", "Graphite", "Cream", "Sky Blue", "Violet"],
    notes: "First four colors from Samsung US; the rest were Samsung.com exclusives (confirm).",
    sources: [S22, S22_ONLINE],
  },
  {
    slug: "galaxy-s22-ultra", name: "Galaxy S22 Ultra", generation: "S22", releaseDate: "2022-02-25", releaseVerification: P, discontinued: true,
    storageVerification: P, storage: [t(128, 119_999, P), t(256, 129_999, R), t(512, 139_999, R), t(1024, 159_999, R)],
    colorVerification: R, colors: ["Phantom Black", "Phantom White", "Green", "Burgundy", "Graphite", "Red", "Sky Blue"],
    notes: "First four colors from Samsung US; Graphite, Red, Sky Blue were Samsung.com exclusives (confirm).",
    sources: [S22_ULTRA, S22_ONLINE],
  },
  // ───── S23 (US release 2023-02-17)
  {
    slug: "galaxy-s23", name: "Galaxy S23", generation: "S23", releaseDate: "2023-02-17", releaseVerification: P, discontinued: true,
    storageVerification: P, storage: [t(128, 79_999, P), t(256, 85_999, R)],
    colorVerification: R, colors: ["Phantom Black", "Cream", "Green", "Lavender", "Lime", "Graphite"],
    notes: "Samsung US lists Lime, Graphite, Sky Blue, Red as Samsung.com exclusives for the series without saying which model; Sky Blue and Red believed Ultra-only (confirm).",
    sources: [S23],
  },
  {
    slug: "galaxy-s23-plus", name: "Galaxy S23+", generation: "S23", releaseDate: "2023-02-17", releaseVerification: P, discontinued: true,
    storageVerification: P, storage: [t(256, 99_999, P), t(512, 111_999, R)],
    colorVerification: R, colors: ["Phantom Black", "Cream", "Green", "Lavender", "Lime", "Graphite"],
    sources: [S23],
  },
  {
    slug: "galaxy-s23-ultra", name: "Galaxy S23 Ultra", generation: "S23", releaseDate: "2023-02-17", releaseVerification: P, discontinued: true,
    storageVerification: P, storage: [t(256, 119_999, P), t(512, 137_999, R), t(1024, 161_999, R)],
    colorVerification: P, colors: ["Phantom Black", "Cream", "Green", "Lavender", "Lime", "Graphite", "Sky Blue", "Red"],
    sources: [S23],
  },
  {
    slug: "galaxy-s23-fe", name: "Galaxy S23 FE", generation: "S23", releaseDate: "2023-10-26", releaseVerification: P, discontinued: null,
    storageVerification: P, storage: [t(128, 59_999, R), t(256, null, U)],
    colorVerification: P, colors: ["Mint", "Cream", "Graphite", "Purple", "Indigo", "Tangerine"],
    notes: "Samsung US gives no price. Indigo and Tangerine were Samsung.com exclusives. 256GB launch price unknown — set it in admin to get an estimate.",
    sources: [S23_FE],
  },
  // ───── S24 (US release 2024-01-31)
  {
    slug: "galaxy-s24", name: "Galaxy S24", generation: "S24", releaseDate: "2024-01-31", releaseVerification: P, discontinued: null,
    storageVerification: P, storage: [t(128, 79_999, P), t(256, 85_999, R)],
    colorVerification: P, colors: S24_COLORS,
    notes: "Jade Green, Sapphire Blue, Sandstone Orange are Samsung.com exclusives.",
    sources: [S24],
  },
  {
    slug: "galaxy-s24-plus", name: "Galaxy S24+", generation: "S24", releaseDate: "2024-01-31", releaseVerification: P, discontinued: null,
    storageVerification: P, storage: [t(256, 99_999, P), t(512, 111_999, R)],
    colorVerification: P, colors: S24_COLORS,
    sources: [S24],
  },
  {
    slug: "galaxy-s24-ultra", name: "Galaxy S24 Ultra", generation: "S24", releaseDate: "2024-01-31", releaseVerification: P, discontinued: null,
    storageVerification: P, storage: [t(256, 129_999, P), t(512, 141_999, R), t(1024, 165_999, R)],
    colorVerification: P,
    colors: ["Titanium Gray", "Titanium Black", "Titanium Violet", "Titanium Yellow", "Titanium Green", "Titanium Blue", "Titanium Orange"],
    notes: "Titanium Green, Blue, Orange are Samsung.com exclusives.",
    sources: [S24],
  },
  {
    slug: "galaxy-s24-fe", name: "Galaxy S24 FE", generation: "S24", releaseDate: "2024-10-03", releaseVerification: R, discontinued: null,
    storageVerification: R, storage: [t(128, 64_999, P), t(256, 70_999, R)],
    colorVerification: P, colors: ["Blue", "Graphite", "Gray", "Mint"],
    notes: "Samsung US (2024-09-26) gives the $649.99 starting price and colors, not the on-sale date or storage list.",
    sources: [S24_FE],
  },
  // ───── S25 (US release 2025-02-07)
  {
    slug: "galaxy-s25", name: "Galaxy S25", generation: "S25", releaseDate: "2025-02-07", releaseVerification: P, discontinued: null,
    storageVerification: P, storage: [t(128, 79_999, P), t(256, 85_999, R)],
    colorVerification: P, colors: S25_COLORS,
    notes: "Blueblack, Coralred, Pinkgold are Samsung.com exclusives.",
    sources: [S25],
  },
  {
    slug: "galaxy-s25-plus", name: "Galaxy S25+", generation: "S25", releaseDate: "2025-02-07", releaseVerification: P, discontinued: null,
    storageVerification: P, storage: [t(256, 99_999, P), t(512, 111_999, R)],
    colorVerification: P, colors: S25_COLORS,
    sources: [S25],
  },
  {
    slug: "galaxy-s25-ultra", name: "Galaxy S25 Ultra", generation: "S25", releaseDate: "2025-02-07", releaseVerification: P, discontinued: null,
    storageVerification: P, storage: [t(256, 129_999, P), t(512, 141_999, R), t(1024, 165_999, R)],
    colorVerification: P,
    colors: ["Titanium Silverblue", "Titanium Whitesilver", "Titanium Gray", "Titanium Black", "Titanium Pinkgold", "Titanium Jetblack", "Titanium Jadegreen"],
    notes: "Titanium Pinkgold, Jetblack, Jadegreen are Samsung.com exclusives.",
    sources: [S25],
  },
  {
    slug: "galaxy-s25-edge", name: "Galaxy S25 Edge", generation: "S25", releaseDate: "2025-05-30", releaseVerification: P, discontinued: null,
    storageVerification: P, storage: [t(256, 109_999, P), t(512, 121_999, P)],
    colorVerification: P, colors: ["Titanium Silver", "Titanium Jetblack", "Titanium Icyblue"],
    sources: [S25_EDGE],
  },
  {
    slug: "galaxy-s25-fe", name: "Galaxy S25 FE", generation: "S25", releaseDate: "2025-09-04", releaseVerification: P, discontinued: null,
    storageVerification: P, storage: [t(128, 64_999, P), t(256, 70_999, R)],
    colorVerification: P, colors: ["Icyblue", "Jetblack", "Navy", "White"],
    notes: "US models: 128GB and 256GB (512GB sold elsewhere).",
    sources: [S25_FE],
  },
  // ───── S26 (US release 2026-03-10)
  {
    slug: "galaxy-s26", name: "Galaxy S26", generation: "S26", releaseDate: "2026-03-10", releaseVerification: P, discontinued: false,
    storageVerification: P, storage: [t(256, 89_999, P), t(512, 109_999, S)],
    colorVerification: P, colors: S26_COLORS,
    notes: "Pink Gold and Silver Shadow are Samsung.com exclusives. Samsung US dated 2026-03-10: 'Starting today'.",
    sources: [S26, S26_TIERS],
  },
  {
    slug: "galaxy-s26-plus", name: "Galaxy S26+", generation: "S26", releaseDate: "2026-03-10", releaseVerification: P, discontinued: false,
    storageVerification: P, storage: [t(256, 109_999, P), t(512, 129_999, S)],
    colorVerification: P, colors: S26_COLORS,
    sources: [S26, S26_TIERS],
  },
  {
    slug: "galaxy-s26-ultra", name: "Galaxy S26 Ultra", generation: "S26", releaseDate: "2026-03-10", releaseVerification: P, discontinued: false,
    storageVerification: P, storage: [t(256, 129_999, P), t(512, 149_999, S), t(1024, 179_999, S)],
    colorVerification: P, colors: S26_COLORS,
    sources: [S26, S26_TIERS],
  },
  {
    slug: "galaxy-s26-fe", name: "Galaxy S26 FE", generation: "S26", releaseDate: "2026-09-04", releaseVerification: S, discontinued: false,
    storageVerification: S, storage: [t(128, 69_999, S), t(256, null, U)],
    colorVerification: P, colors: ["Blueberry", "Graphite", "Pistachio"],
    notes: "Samsung (global) lists 128/256/512GB, colors, on sale Sept 4 in select markets; US reports say no 512GB. 256GB US price unclear (one report says $799) — set it in admin to get an estimate.",
    sources: [S26_FE, S26_FE_US],
  },
];

export const colorName = (c: GalaxyColor) => (typeof c === "string" ? c : c.name);

/** "galaxy-s24-ultra" → "S24U"; "galaxy-s25-edge" → "S25EDGE". Prefixed with SAM- in SKU codes. */
export const galaxyToken = (slug: string) =>
  slug.replace(/^galaxy-/, "").replace(/-ultra$/, "U").replace(/-plus$/, "PL").replace(/-fe$/, "FE").replace(/-edge$/, "EDGE").replace(/-/g, "").toUpperCase();
const colorToken = (c: string) => c.replace(/[^A-Za-z0-9]/g, "").toUpperCase();

/** Every real storage × colour pair (respecting colours a source limits to some sizes). */
export function galaxySkus(models: GalaxySeed[] = GALAXY_MODELS): { code: string; slug: string; gb: number; color: string }[] {
  return models.flatMap((m) =>
    m.storage.flatMap((s) =>
      m.colors
        .filter((c) => typeof c === "string" || c.onlyGb.includes(s.gb))
        .map((c) => ({ code: `SAM-${galaxyToken(m.slug)}-${s.gb}-${colorToken(colorName(c))}`, slug: m.slug, gb: s.gb, color: colorName(c) }))
    )
  );
}
