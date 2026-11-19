/**
 * Tablets: Apple iPad and Samsung Galaxy Tab models released in the US from 2022 on (US models, every screen size).
 * Same rules as data/catalog.ts and data/samsung.ts: every fact says how sure we are.
 *  - VERIFIED_PRIMARY    read from Apple Newsroom / Apple Support or the Samsung US Newsroom on 2026-11-16
 *  - VERIFIED_SECONDARY  read from a reputable third-party report on 2026-11-16
 *  - NEEDS_REVIEW        product knowledge, not re-read this session → queued for admin confirmation
 *  - UNKNOWN             not established; left empty (no estimate is ever made from an unknown)
 *
 * Wi-Fi and cellular versions are separate models: they launched at different prices and resell differently.
 * The press releases give a starting price per model, so the base storage tier is usually primary and the
 * upper tiers are flagged. Apple's cellular premium is the same at every size ($150 on iPad, iPad mini and
 * iPad Air; $200 on iPad Pro), so the upper cellular tiers follow the Wi-Fi ones and are flagged the same way.
 * Prices are cents ($599 = 59_900). scripts/build-tablets.ts turns this into supabase/migrations/0012_tablets.sql.
 */
import type { SourceRef, Verification } from "./catalog";

export type Connectivity = "WIFI" | "CELLULAR";

export interface TabletTier {
  gb: number;
  launchMsrpCents: number | null;
  msrpVerification: Verification;
}

export interface TabletSeed {
  slug: string;
  manufacturer: "apple" | "samsung";
  /** what the customer picks first, e.g. "iPad Air 11-inch (M3)"; the Wi-Fi and cellular versions share it */
  family: string;
  /** the family plus its connectivity, e.g. "iPad Air 11-inch (M3) Wi-Fi + Cellular" */
  name: string;
  /** the wizard's heading for the family: "iPad Air", "Galaxy Tab S10" … */
  generation: string;
  connectivity: Connectivity;
  screenInches: number;
  display: "OLED" | "LCD";
  /** null when it unlocks with a face scan only (no fingerprint reader) */
  biometrics: "FACE_ID" | "TOUCH_ID" | "FINGERPRINT_FACE" | null;
  /** US in-store availability; null when we couldn't pin the day (no market estimate until it's set) */
  releaseDate: string | null;
  releaseVerification: Verification;
  discontinued: boolean | null;
  storageVerification: Verification;
  storage: TabletTier[];
  colorVerification: Verification;
  colors: string[];
  notes?: string;
  sources: SourceRef[];
}

const P = "VERIFIED_PRIMARY" as const;
const S = "VERIFIED_SECONDARY" as const;
const R = "NEEDS_REVIEW" as const;
const U = "UNKNOWN" as const;
const ACCESSED = "2026-11-16";
const t = (gb: number, launchMsrpCents: number | null, msrpVerification: Verification): TabletTier => ({ gb, launchMsrpCents, msrpVerification });
const apple = (name: string, path: string): SourceRef => ({ name: `Apple Newsroom — ${name}`, url: `https://www.apple.com/newsroom/${path}/`, verification: P, accessed: ACCESSED });
const samsung = (name: string, path: string): SourceRef => ({ name: `Samsung US Newsroom — ${name}`, url: `https://news.samsung.com/us/${path}/`, verification: P, accessed: ACCESSED });
const other = (name: string, url: string): SourceRef => ({ name, url, verification: S, accessed: ACCESSED });

// ───── Apple sources
const AIR_M1 = apple("iPad Air (M1)", "2022/03/apple-introduces-the-most-powerful-and-versatile-ipad-air-ever");
const IPAD_10 = apple("iPad (10th generation)", "2022/10/apple-unveils-completely-redesigned-ipad-in-four-vibrant-colors");
const PRO_M2 = apple("iPad Pro (M2)", "2022/10/apple-introduces-next-generation-ipad-pro-supercharged-by-the-m2-chip");
const AIR_M2 = apple("iPad Air (M2)", "2024/05/apple-unveils-the-redesigned-11-inch-and-all-new-13-inch-ipad-air-with-m2");
const PRO_M4 = apple("iPad Pro (M4)", "2024/05/apple-unveils-stunning-new-ipad-pro-with-m4-chip-and-apple-pencil-pro");
const MINI_A17 = apple("iPad mini (A17 Pro)", "2024/10/apple-introduces-powerful-new-ipad-mini-built-for-apple-intelligence");
const AIR_M3 = apple("iPad Air (M3) and iPad (A16)", "2025/03/apple-introduces-ipad-air-with-powerful-m3-chip-and-new-magic-keyboard");
const IPAD_A16_SPECS: SourceRef = { name: "Apple Support — iPad (A16) tech specs", url: "https://support.apple.com/en-us/122240", verification: P, accessed: ACCESSED };
const PRO_M5 = apple("iPad Pro (M5)", "2025/10/apple-introduces-the-powerful-new-ipad-pro-with-the-m5-chip");
const AIR_M4 = apple("iPad Air (M4)", "2026/03/apple-introduces-the-new-ipad-air-powered-by-m4");
const MINI_A20 = apple("iPad mini (A20 Pro)", "2026/10/apple-gives-ipad-mini-its-biggest-update-ever");
const MINI_A20_SPECS: SourceRef = { name: "Apple Support — iPad mini (A20 Pro) tech specs", url: "https://support.apple.com/149482", verification: P, accessed: ACCESSED };

// ───── Samsung sources
const TAB_S8 = samsung("Galaxy Tab S8 series", "galaxy-tab8-unpacked");
const TAB_S8_SPECS = other("Wikipedia (via Wikiwand) — Galaxy Tab S8 sizes, panels and storage", "https://www.wikiwand.com/en/articles/Galaxy_Tab_S8");
const TAB_A8 = samsung("Galaxy Tab A8", "introducing-samsungs-new-galaxy-tab-a8-more-screen-more-power-more-performance");
const TAB_S9 = samsung("Galaxy Tab S9 series", "samsung-galaxy-tab-s9-sets-new-standard-to-bring-galaxys-premium-experience-to-tablet-unpacked-2023");
const TAB_S9_FE = samsung("Galaxy Tab S9 FE series", "samsung-galaxy-s23-fe-galaxy-tab-s9-fe-galaxy-buds-fe-bring-standout-features-to-even-more-users");
const TAB_A9P = other("9to5Google — Galaxy Tab A9+ US release and prices", "https://9to5google.com/2024/01/12/galaxy-tab-a9-plus-us-release/");
const TAB_S6L_24 = other("Liliputing — Galaxy Tab S6 Lite (2024) US prices", "https://liliputing.com/samsung-galaxy-tab-s6-lite-2024-is-now-available-in-the-us-for-330-and-up/");
const TAB_S10 = samsung("Galaxy Tab S10 series", "galaxy-tab-s10-series-samsung-ai-ready-tablet");
const TAB_S10_FE = samsung("Galaxy Tab S10 FE series", "galaxy-tab-s10-fe-series-intelligent-experiences-premium-versatile-design");
const TAB_S10_LITE = samsung("Galaxy Tab S10 Lite", "samsung-galaxy-tab-s10-lite-value-packed-tablet-for-everyday-needs");
const TAB_S10_LITE_PRICE = other("SamMobile — Galaxy Tab S10 Lite US price", "https://www.sammobile.com/news/galaxy-tab-s10-lite-price-usa/");
const TAB_S11 = samsung("Galaxy Tab S11 series", "samsung-unveils-galaxy-tab-s11-series");
const TAB_A11P = samsung("Galaxy Tab A11+", "samsung-welcomes-galaxy-a17-5g-galaxy-tab-a11-galaxy-ecosystem");
const TAB_S12 = samsung("Galaxy Tab S12 series", "samsung-introduces-galaxy-tab-s12-series-ultimate-productivity-powerhouse-growth");

type AppleBase = Omit<TabletSeed, "slug" | "name" | "connectivity" | "storage" | "manufacturer"> & { slug: string; wifi: TabletTier[]; cellular: TabletTier[] };

/** One iPad, as its Wi-Fi and its Wi-Fi + Cellular model. */
function ipad(b: AppleBase): TabletSeed[] {
  const { wifi, cellular, slug, ...rest } = b;
  return [
    { ...rest, manufacturer: "apple", slug: `${slug}-wifi`, name: `${b.family} Wi-Fi`, connectivity: "WIFI", storage: wifi },
    { ...rest, manufacturer: "apple", slug: `${slug}-cellular`, name: `${b.family} Wi-Fi + Cellular`, connectivity: "CELLULAR", storage: cellular },
  ];
}

/** Upper tiers from product knowledge: the base tier is primary, the rest go to the research list. */
const tiers = (base: [number, number], ...rest: [number, number | null][]): TabletTier[] => [
  t(base[0], base[1], P),
  ...rest.map(([gb, cents]) => t(gb, cents, cents === null ? U : R)),
];
/** The same tiers with Apple's cellular premium added. */
const plus = (list: TabletTier[], premium: number): TabletTier[] =>
  list.map((x) => ({ ...x, launchMsrpCents: x.launchMsrpCents === null ? null : x.launchMsrpCents + premium }));

const AIR_11 = tiers([128, 59_900], [256, 69_900], [512, 89_900], [1024, 109_900]);
const AIR_13 = tiers([128, 79_900], [256, 89_900], [512, 109_900], [1024, 129_900]);
const PRO_11 = tiers([256, 99_900], [512, 119_900], [1024, 159_900], [2048, 199_900]);
const PRO_13 = tiers([256, 129_900], [512, 149_900], [1024, 189_900], [2048, 229_900]);
const AIR_COLORS = ["Blue", "Purple", "Starlight", "Space Gray"];
const PRO_COLORS = ["Space Black", "Silver"];

export const IPADS: TabletSeed[] = [
  // ───── 2026
  ...ipad({
    slug: "ipad-mini-a20-pro", family: "iPad mini (A20 Pro)", generation: "iPad mini", screenInches: 8.5, display: "OLED", biometrics: "TOUCH_ID",
    releaseDate: "2026-11-06", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: ["Midnight", "Starlight"],
    wifi: [t(128, 69_900, P), t(256, null, U), t(512, null, U)], cellular: [t(128, 84_900, P), t(256, null, U), t(512, null, U)],
    notes: "OLED display, Touch ID in the top button (Apple Support specs). Upper-tier prices not in the press release.",
    sources: [MINI_A20, MINI_A20_SPECS],
  }),
  ...ipad({
    slug: "ipad-air-13-m4", family: "iPad Air 13-inch (M4)", generation: "iPad Air", screenInches: 13, display: "LCD", biometrics: "TOUCH_ID",
    releaseDate: "2026-03-11", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: AIR_COLORS,
    wifi: AIR_13, cellular: plus(AIR_13, 15_000), sources: [AIR_M4],
  }),
  ...ipad({
    slug: "ipad-air-11-m4", family: "iPad Air 11-inch (M4)", generation: "iPad Air", screenInches: 11, display: "LCD", biometrics: "TOUCH_ID",
    releaseDate: "2026-03-11", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: AIR_COLORS,
    wifi: AIR_11, cellular: plus(AIR_11, 15_000), sources: [AIR_M4],
  }),
  // ───── 2025
  ...ipad({
    slug: "ipad-pro-13-m5", family: "iPad Pro 13-inch (M5)", generation: "iPad Pro", screenInches: 13, display: "OLED", biometrics: "FACE_ID",
    releaseDate: "2025-10-22", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: PRO_COLORS,
    wifi: PRO_13, cellular: plus(PRO_13, 20_000), sources: [PRO_M5],
  }),
  ...ipad({
    slug: "ipad-pro-11-m5", family: "iPad Pro 11-inch (M5)", generation: "iPad Pro", screenInches: 11, display: "OLED", biometrics: "FACE_ID",
    releaseDate: "2025-10-22", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: PRO_COLORS,
    wifi: PRO_11, cellular: plus(PRO_11, 20_000), sources: [PRO_M5],
  }),
  ...ipad({
    slug: "ipad-air-13-m3", family: "iPad Air 13-inch (M3)", generation: "iPad Air", screenInches: 13, display: "LCD", biometrics: "TOUCH_ID",
    releaseDate: "2025-03-12", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: AIR_COLORS,
    wifi: AIR_13, cellular: plus(AIR_13, 15_000), sources: [AIR_M3],
  }),
  ...ipad({
    slug: "ipad-air-11-m3", family: "iPad Air 11-inch (M3)", generation: "iPad Air", screenInches: 11, display: "LCD", biometrics: "TOUCH_ID",
    releaseDate: "2025-03-12", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: AIR_COLORS,
    wifi: AIR_11, cellular: plus(AIR_11, 15_000), sources: [AIR_M3],
  }),
  ...ipad({
    slug: "ipad-a16", family: "iPad (A16)", generation: "iPad", screenInches: 11, display: "LCD", biometrics: "TOUCH_ID",
    releaseDate: "2025-03-12", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: ["Blue", "Pink", "Yellow", "Silver"],
    wifi: tiers([128, 34_900], [256, 44_900], [512, 64_900]), cellular: plus(tiers([128, 34_900], [256, 44_900], [512, 64_900]), 15_000),
    notes: "Sold as \"iPad 11-inch (A16)\"; 10.86-inch display.", sources: [AIR_M3, IPAD_A16_SPECS],
  }),
  // ───── 2024
  ...ipad({
    slug: "ipad-mini-a17-pro", family: "iPad mini (A17 Pro)", generation: "iPad mini", screenInches: 8.3, display: "LCD", biometrics: "TOUCH_ID",
    releaseDate: "2024-10-23", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: ["Blue", "Purple", "Starlight", "Space Gray"],
    wifi: tiers([128, 49_900], [256, 59_900], [512, 79_900]), cellular: plus(tiers([128, 49_900], [256, 59_900], [512, 79_900]), 15_000), sources: [MINI_A17],
  }),
  ...ipad({
    slug: "ipad-pro-13-m4", family: "iPad Pro 13-inch (M4)", generation: "iPad Pro", screenInches: 13, display: "OLED", biometrics: "FACE_ID",
    releaseDate: "2024-05-15", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: PRO_COLORS,
    wifi: PRO_13, cellular: plus(PRO_13, 20_000), sources: [PRO_M4],
  }),
  ...ipad({
    slug: "ipad-pro-11-m4", family: "iPad Pro 11-inch (M4)", generation: "iPad Pro", screenInches: 11, display: "OLED", biometrics: "FACE_ID",
    releaseDate: "2024-05-15", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: PRO_COLORS,
    wifi: PRO_11, cellular: plus(PRO_11, 20_000), sources: [PRO_M4],
  }),
  ...ipad({
    slug: "ipad-air-13-m2", family: "iPad Air 13-inch (M2)", generation: "iPad Air", screenInches: 13, display: "LCD", biometrics: "TOUCH_ID",
    releaseDate: "2024-05-15", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: AIR_COLORS,
    wifi: AIR_13, cellular: plus(AIR_13, 15_000), sources: [AIR_M2],
  }),
  ...ipad({
    slug: "ipad-air-11-m2", family: "iPad Air 11-inch (M2)", generation: "iPad Air", screenInches: 11, display: "LCD", biometrics: "TOUCH_ID",
    releaseDate: "2024-05-15", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: AIR_COLORS,
    wifi: AIR_11, cellular: plus(AIR_11, 15_000), sources: [AIR_M2],
  }),
  // ───── 2022
  ...ipad({
    slug: "ipad-pro-12-9-6th-gen", family: "iPad Pro 12.9-inch (6th generation)", generation: "iPad Pro", screenInches: 12.9, display: "LCD", biometrics: "FACE_ID",
    releaseDate: "2022-10-26", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: ["Space Gray", "Silver"],
    wifi: tiers([128, 109_900], [256, 119_900], [512, 139_900], [1024, 179_900], [2048, 219_900]),
    cellular: plus(tiers([128, 109_900], [256, 119_900], [512, 139_900], [1024, 179_900], [2048, 219_900]), 20_000),
    notes: "M2 chip. Mini-LED (Liquid Retina XDR) LCD.", sources: [PRO_M2],
  }),
  ...ipad({
    slug: "ipad-pro-11-4th-gen", family: "iPad Pro 11-inch (4th generation)", generation: "iPad Pro", screenInches: 11, display: "LCD", biometrics: "FACE_ID",
    releaseDate: "2022-10-26", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: ["Space Gray", "Silver"],
    wifi: tiers([128, 79_900], [256, 89_900], [512, 109_900], [1024, 149_900], [2048, 189_900]),
    cellular: plus(tiers([128, 79_900], [256, 89_900], [512, 109_900], [1024, 149_900], [2048, 189_900]), 20_000),
    notes: "M2 chip.", sources: [PRO_M2],
  }),
  ...ipad({
    slug: "ipad-10th-gen", family: "iPad (10th generation)", generation: "iPad", screenInches: 10.9, display: "LCD", biometrics: "TOUCH_ID",
    releaseDate: "2022-10-26", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: ["Blue", "Pink", "Yellow", "Silver"],
    wifi: tiers([64, 44_900], [256, 59_900]), cellular: plus(tiers([64, 44_900], [256, 59_900]), 15_000),
    notes: "Launched at $449; Apple later cut it to $349, which doesn't change the launch price used here.", sources: [IPAD_10],
  }),
  ...ipad({
    slug: "ipad-air-5th-gen", family: "iPad Air (5th generation)", generation: "iPad Air", screenInches: 10.9, display: "LCD", biometrics: "TOUCH_ID",
    releaseDate: "2022-03-18", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: ["Space Gray", "Starlight", "Pink", "Purple", "Blue"],
    wifi: tiers([64, 59_900], [256, 74_900]), cellular: plus(tiers([64, 59_900], [256, 74_900]), 15_000),
    notes: "M1 chip.", sources: [AIR_M1],
  }),
];

type GalaxyTabInput = Omit<TabletSeed, "manufacturer" | "name" | "family" | "generation"> & { family: string; generation: string; suffix?: string };
const tab = (x: GalaxyTabInput): TabletSeed => {
  const { suffix, ...rest } = x;
  return { ...rest, manufacturer: "samsung", name: `${x.family} ${suffix ?? (x.connectivity === "WIFI" ? "Wi-Fi" : "5G")}` };
};
const S_FLAGSHIP = { display: "OLED" as const, biometrics: "FINGERPRINT_FACE" as const };

export const GALAXY_TABS: TabletSeed[] = [
  // ───── 2026
  tab({
    slug: "galaxy-tab-s12-ultra-wifi", family: "Galaxy Tab S12 Ultra", generation: "Galaxy Tab S12", connectivity: "WIFI", screenInches: 14.6, ...S_FLAGSHIP,
    releaseDate: "2026-10-07", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: ["Gray", "Silver"],
    storage: [t(256, 139_999, P), t(512, null, U), t(1024, null, U)], sources: [TAB_S12],
  }),
  tab({
    slug: "galaxy-tab-s12-plus-wifi", family: "Galaxy Tab S12+", generation: "Galaxy Tab S12", connectivity: "WIFI", screenInches: 12.6, ...S_FLAGSHIP,
    releaseDate: "2026-10-07", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: ["Gray", "Silver"],
    storage: [t(256, 119_999, P), t(512, null, U)], notes: "A 5G version exists; its US price wasn't published, so it isn't listed yet.", sources: [TAB_S12],
  }),
  tab({
    slug: "galaxy-tab-a11-plus-wifi", family: "Galaxy Tab A11+", generation: "Galaxy Tab A", connectivity: "WIFI", screenInches: 11, display: "LCD", biometrics: null,
    releaseDate: "2026-01-08", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: ["Gray", "Silver"],
    storage: [t(128, 24_999, P), t(256, null, U)], notes: "A 5G version is sold through carriers; its price wasn't published, so it isn't listed yet.", sources: [TAB_A11P],
  }),
  // ───── 2025
  tab({
    slug: "galaxy-tab-s11-ultra-wifi", family: "Galaxy Tab S11 Ultra", generation: "Galaxy Tab S11", connectivity: "WIFI", screenInches: 14.6, ...S_FLAGSHIP,
    releaseDate: "2025-09-04", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: ["Gray", "Silver"],
    storage: [t(256, 119_999, P), t(512, null, U), t(1024, null, U)], sources: [TAB_S11],
  }),
  tab({
    slug: "galaxy-tab-s11-wifi", family: "Galaxy Tab S11", generation: "Galaxy Tab S11", connectivity: "WIFI", screenInches: 11, ...S_FLAGSHIP,
    releaseDate: "2025-09-04", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: ["Gray", "Silver"],
    storage: [t(128, 79_999, P), t(256, null, U), t(512, null, U)], sources: [TAB_S11],
  }),
  tab({
    slug: "galaxy-tab-s10-lite-wifi", family: "Galaxy Tab S10 Lite", generation: "Galaxy Tab S10", connectivity: "WIFI", screenInches: 10.9, display: "LCD", biometrics: null,
    releaseDate: "2025-09-04", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: ["Gray", "Silver", "Coralred"],
    storage: [t(128, 34_999, S), t(256, null, U)], notes: "US price from SamMobile ($349); Samsung's release gives specs and the date only.",
    sources: [TAB_S10_LITE, TAB_S10_LITE_PRICE],
  }),
  tab({
    slug: "galaxy-tab-s10-fe-plus-wifi", family: "Galaxy Tab S10 FE+", generation: "Galaxy Tab S10", connectivity: "WIFI", screenInches: 13.1, display: "LCD", biometrics: "FINGERPRINT_FACE",
    releaseDate: "2025-04-10", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: ["Gray", "Silver", "Blue"],
    storage: [t(128, 64_999, P), t(256, null, U)], sources: [TAB_S10_FE],
  }),
  tab({
    slug: "galaxy-tab-s10-fe-wifi", family: "Galaxy Tab S10 FE", generation: "Galaxy Tab S10", connectivity: "WIFI", screenInches: 10.9, display: "LCD", biometrics: "FINGERPRINT_FACE",
    releaseDate: "2025-04-10", releaseVerification: P, discontinued: false, storageVerification: P, colorVerification: P, colors: ["Gray", "Silver", "Blue"],
    storage: [t(128, 49_999, P), t(256, null, U)], sources: [TAB_S10_FE],
  }),
  tab({
    slug: "galaxy-tab-s10-fe-5g", family: "Galaxy Tab S10 FE", generation: "Galaxy Tab S10", connectivity: "CELLULAR", screenInches: 10.9, display: "LCD", biometrics: "FINGERPRINT_FACE",
    releaseDate: "2025-04-10", releaseVerification: P, discontinued: false, storageVerification: R, colorVerification: P, colors: ["Gray"],
    storage: [t(128, 59_999, P)], notes: "Samsung lists the 5G version in Gray only.", sources: [TAB_S10_FE],
  }),
  // ───── 2024
  tab({
    slug: "galaxy-tab-s10-ultra-wifi", family: "Galaxy Tab S10 Ultra", generation: "Galaxy Tab S10", connectivity: "WIFI", screenInches: 14.6, ...S_FLAGSHIP,
    releaseDate: "2024-10-03", releaseVerification: R, discontinued: null, storageVerification: P, colorVerification: P, colors: ["Moonstone Gray", "Platinum Silver"],
    storage: [t(256, 119_999, P), t(512, null, U), t(1024, null, U)], sources: [TAB_S10],
  }),
  tab({
    slug: "galaxy-tab-s10-plus-wifi", family: "Galaxy Tab S10+", generation: "Galaxy Tab S10", connectivity: "WIFI", screenInches: 12.4, ...S_FLAGSHIP,
    releaseDate: "2024-10-03", releaseVerification: R, discontinued: null, storageVerification: P, colorVerification: P, colors: ["Moonstone Gray", "Platinum Silver"],
    storage: [t(256, 99_999, P), t(512, null, U)], notes: "A 5G version is sold at AT&T, T-Mobile and Verizon; its price wasn't published, so it isn't listed yet.", sources: [TAB_S10],
  }),
  tab({
    slug: "galaxy-tab-s6-lite-2024-wifi", family: "Galaxy Tab S6 Lite (2024)", generation: "Galaxy Tab S6 Lite", connectivity: "WIFI", screenInches: 10.4, display: "LCD", biometrics: null,
    releaseDate: "2024-04-08", releaseVerification: S, discontinued: null, storageVerification: S, colorVerification: R, colors: ["Oxford Gray", "Mint", "Chiffon Pink"],
    storage: [t(64, 32_999, S), t(128, 39_999, S)], notes: "Launched in the US through Amazon.", sources: [TAB_S6L_24],
  }),
  tab({
    slug: "galaxy-tab-a9-plus-wifi", family: "Galaxy Tab A9+", generation: "Galaxy Tab A", connectivity: "WIFI", screenInches: 11, display: "LCD", biometrics: null,
    releaseDate: "2024-01-12", releaseVerification: S, discontinued: null, storageVerification: S, colorVerification: S, colors: ["Graphite", "Silver", "Navy"],
    storage: [t(64, 21_999, S), t(128, 26_999, S)], notes: "Navy was sold on Samsung.com only.", sources: [TAB_A9P],
  }),
  tab({
    slug: "galaxy-tab-a9-plus-5g", family: "Galaxy Tab A9+", generation: "Galaxy Tab A", connectivity: "CELLULAR", screenInches: 11, display: "LCD", biometrics: null,
    releaseDate: "2024-01-12", releaseVerification: S, discontinued: null, storageVerification: S, colorVerification: S, colors: ["Graphite"],
    storage: [t(64, 26_999, S)], notes: "Sold through T-Mobile, Verizon, AT&T and US Cellular; Graphite only.", sources: [TAB_A9P],
  }),
  // ───── 2023
  tab({
    slug: "galaxy-tab-s9-fe-plus-wifi", family: "Galaxy Tab S9 FE+", generation: "Galaxy Tab S9", connectivity: "WIFI", screenInches: 12.4, display: "LCD", biometrics: "FINGERPRINT_FACE",
    releaseDate: "2023-10-10", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: ["Mint", "Silver", "Gray", "Lavender"],
    storage: [t(128, 59_999, R), t(256, null, U)], notes: "Samsung gave one starting price ($449.99) for the FE series; the FE+ price is product knowledge.", sources: [TAB_S9_FE],
  }),
  tab({
    slug: "galaxy-tab-s9-fe-wifi", family: "Galaxy Tab S9 FE", generation: "Galaxy Tab S9", connectivity: "WIFI", screenInches: 10.9, display: "LCD", biometrics: "FINGERPRINT_FACE",
    releaseDate: "2023-10-10", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: ["Mint", "Silver", "Gray", "Lavender"],
    storage: [t(128, 44_999, P), t(256, null, U)], sources: [TAB_S9_FE],
  }),
  tab({
    slug: "galaxy-tab-s9-ultra-wifi", family: "Galaxy Tab S9 Ultra", generation: "Galaxy Tab S9", connectivity: "WIFI", screenInches: 14.6, ...S_FLAGSHIP,
    releaseDate: "2023-08-11", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: ["Beige", "Graphite"],
    storage: [t(256, 119_999, P), t(512, null, U), t(1024, null, U)], sources: [TAB_S9],
  }),
  tab({
    slug: "galaxy-tab-s9-plus-wifi", family: "Galaxy Tab S9+", generation: "Galaxy Tab S9", connectivity: "WIFI", screenInches: 12.4, ...S_FLAGSHIP,
    releaseDate: "2023-08-11", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: ["Beige", "Graphite"],
    storage: [t(256, 99_999, P), t(512, null, U)], sources: [TAB_S9],
  }),
  tab({
    slug: "galaxy-tab-s9-plus-5g", family: "Galaxy Tab S9+", generation: "Galaxy Tab S9", connectivity: "CELLULAR", screenInches: 12.4, ...S_FLAGSHIP,
    releaseDate: "2023-08-11", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: R, colors: ["Beige", "Graphite"],
    storage: [t(256, 114_999, P)], notes: "Colors may vary by carrier.", sources: [TAB_S9],
  }),
  tab({
    slug: "galaxy-tab-s9-wifi", family: "Galaxy Tab S9", generation: "Galaxy Tab S9", connectivity: "WIFI", screenInches: 11, ...S_FLAGSHIP,
    releaseDate: "2023-08-11", releaseVerification: P, discontinued: true, storageVerification: P, colorVerification: P, colors: ["Beige", "Graphite"],
    storage: [t(128, 79_999, P), t(256, null, U)], sources: [TAB_S9],
  }),
  // ───── 2022
  tab({
    slug: "galaxy-tab-s6-lite-2022-wifi", family: "Galaxy Tab S6 Lite (2022)", generation: "Galaxy Tab S6 Lite", connectivity: "WIFI", screenInches: 10.4, display: "LCD", biometrics: null,
    releaseDate: null, releaseVerification: U, discontinued: true, storageVerification: R, colorVerification: R, colors: ["Oxford Gray", "Angora Blue", "Chiffon Pink"],
    storage: [t(64, null, U), t(128, null, U)],
    notes: "US release day and price not confirmed: no automatic estimate until they're set in admin.", sources: [TAB_S6L_24],
  }),
  tab({
    slug: "galaxy-tab-s8-ultra-wifi", family: "Galaxy Tab S8 Ultra", generation: "Galaxy Tab S8", connectivity: "WIFI", screenInches: 14.6, ...S_FLAGSHIP,
    releaseDate: "2022-02-25", releaseVerification: S, discontinued: true, storageVerification: S, colorVerification: P, colors: ["Graphite"],
    storage: [t(128, 109_999, P), t(256, null, U), t(512, null, U)], sources: [TAB_S8, TAB_S8_SPECS],
  }),
  tab({
    slug: "galaxy-tab-s8-plus-wifi", family: "Galaxy Tab S8+", generation: "Galaxy Tab S8", connectivity: "WIFI", screenInches: 12.4, ...S_FLAGSHIP,
    releaseDate: "2022-02-25", releaseVerification: S, discontinued: true, storageVerification: S, colorVerification: P, colors: ["Graphite", "Silver", "Pink Gold"],
    storage: [t(128, 89_999, P), t(256, null, U)], sources: [TAB_S8, TAB_S8_SPECS],
  }),
  tab({
    slug: "galaxy-tab-s8-wifi", family: "Galaxy Tab S8", generation: "Galaxy Tab S8", connectivity: "WIFI", screenInches: 11, display: "LCD", biometrics: "FINGERPRINT_FACE",
    releaseDate: "2022-02-25", releaseVerification: S, discontinued: true, storageVerification: S, colorVerification: P, colors: ["Graphite", "Silver", "Pink Gold"],
    storage: [t(128, 69_999, P), t(256, null, U)], sources: [TAB_S8, TAB_S8_SPECS],
  }),
  tab({
    slug: "galaxy-tab-a8-wifi", family: "Galaxy Tab A8", generation: "Galaxy Tab A", connectivity: "WIFI", screenInches: 10.5, display: "LCD", biometrics: null,
    releaseDate: null, releaseVerification: U, discontinued: true, storageVerification: P, colorVerification: P, colors: ["Gray", "Silver", "Pink Gold"],
    storage: [t(32, 22_999, R), t(64, null, U), t(128, null, U)],
    notes: "US launch January 2022 (exact day not confirmed). Samsung's release has no US price; $229.99 is product knowledge.", sources: [TAB_A8],
  }),
];

export const TABLETS: TabletSeed[] = [...IPADS, ...GALAXY_TABS];

/** "ipad-air-11-m3-cellular" → "IPADAIR11M3CELLULAR". Prefixed with APL- or SAM- in SKU codes. */
export const tabletToken = (slug: string) => slug.replace(/-/g, "").toUpperCase();
const colorToken = (c: string) => c.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
export const brandOf = (m: TabletSeed) => (m.manufacturer === "apple" ? "APL" : "SAM");

/** Every real storage × colour pair. */
export function tabletSkus(models: TabletSeed[] = TABLETS): { code: string; slug: string; gb: number; color: string }[] {
  return models.flatMap((m) =>
    m.storage.flatMap((s) => m.colors.map((c) => ({ code: `${brandOf(m)}-${tabletToken(m.slug)}-${s.gb}-${colorToken(c)}`, slug: m.slug, gb: s.gb, color: c }))),
  );
}
