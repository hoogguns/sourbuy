/**
 * Sour Buy — Apple iPhone catalog source of truth.
 *
 * Every fact carries a verification status. Nothing here is silently invented:
 *  - VERIFIED_PRIMARY     fetched from an Apple-owned page during research
 *  - VERIFIED_SECONDARY   fetched from a reputable third-party report, not Apple
 *  - NEEDS_REVIEW         from the build team's product knowledge; plausible but not
 *                         re-fetched this session -> queued for admin confirmation
 *  - UNKNOWN              not established; field left null and queued for research
 *
 * The seed generator (scripts/build-seed.ts) turns this into SQL and the database
 * derives a research-queue row for every NEEDS_REVIEW / UNKNOWN field.
 */

export type Verification =
  | "VERIFIED_PRIMARY"
  | "VERIFIED_SECONDARY"
  | "OBSERVED_THIRD_PARTY"
  | "NEEDS_REVIEW"
  | "UNKNOWN";

export interface SourceRef {
  name: string;
  url: string;
  verification: Verification;
  accessed?: string; // ISO date the page was read
}

export interface StorageSeed {
  gb: number;
  /** US launch price for the unconditional, unlocked/full-price device, in whole USD. null = unknown */
  launchMsrpUsd: number | null;
  msrpVerification: Verification;
  /** Carrier-activation promotional launch price, when it differed from full price */
  carrierPromoUsd?: number;
}

export interface ModelSeed {
  slug: string;
  name: string;
  generation: string;
  releaseDate: string | null; // US availability date
  releaseVerification: Verification;
  displayType: "OLED" | "LCD";
  biometrics: "FACE_ID" | "TOUCH_ID";
  /** true = Apple no longer sells it new; null = not established for Nov 2026 */
  discontinued: boolean | null;
  storageVerification: Verification;
  storage: StorageSeed[];
  colorVerification: Verification;
  /** empty array means colors are not yet established -> no SKUs are generated */
  colors: string[];
  notes?: string;
  sources: SourceRef[];
  swappaSlug: string;
}

const wiki = (page: string): SourceRef => ({
  name: "Wikipedia (reference for admin verification)",
  url: `https://en.wikipedia.org/wiki/${page}`,
  verification: "NEEDS_REVIEW",
});

const k = (gb: number, usd: number, carrierPromoUsd?: number): StorageSeed => ({
  gb,
  launchMsrpUsd: usd,
  msrpVerification: "NEEDS_REVIEW",
  ...(carrierPromoUsd ? { carrierPromoUsd } : {}),
});

/** Known-lineup models: facts from product knowledge, all flagged NEEDS_REVIEW. */
const known = (
  m: Omit<ModelSeed, "releaseVerification" | "storageVerification" | "colorVerification">
): ModelSeed => ({
  ...m,
  releaseVerification: "NEEDS_REVIEW",
  storageVerification: "NEEDS_REVIEW",
  colorVerification: "NEEDS_REVIEW",
});

export const SWAPPA_INDEX: SourceRef = {
  name: "Swappa price guide (model list)",
  url: "https://swappa.com/prices",
  verification: "OBSERVED_THIRD_PARTY",
  accessed: "2026-11-03",
};

export const MODELS: ModelSeed[] = [
  known({
    slug: "iphone-se-2", name: "iPhone SE (2nd generation)", generation: "SE", releaseDate: "2020-04-24",
    displayType: "LCD", biometrics: "TOUCH_ID", discontinued: true,
    storage: [k(64, 399), k(128, 449), k(256, 549)],
    colors: ["Black", "White", "(PRODUCT)RED"],
    sources: [wiki("IPhone_SE_(2nd_generation)"), SWAPPA_INDEX], swappaSlug: "apple-iphone-se-2nd-gen",
  }),
  known({
    slug: "iphone-11", name: "iPhone 11", generation: "11", releaseDate: "2019-09-20",
    displayType: "LCD", biometrics: "FACE_ID", discontinued: true,
    storage: [k(64, 699), k(128, 749), k(256, 849)],
    colors: ["Purple", "Yellow", "Green", "Black", "White", "(PRODUCT)RED"],
    sources: [wiki("IPhone_11"), SWAPPA_INDEX], swappaSlug: "apple-iphone-11",
  }),
  known({
    slug: "iphone-11-pro", name: "iPhone 11 Pro", generation: "11", releaseDate: "2019-09-20",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(64, 999), k(256, 1149), k(512, 1349)],
    colors: ["Midnight Green", "Space Gray", "Silver", "Gold"],
    sources: [wiki("IPhone_11_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-11-pro",
  }),
  known({
    slug: "iphone-11-pro-max", name: "iPhone 11 Pro Max", generation: "11", releaseDate: "2019-09-20",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(64, 1099), k(256, 1249), k(512, 1449)],
    colors: ["Midnight Green", "Space Gray", "Silver", "Gold"],
    sources: [wiki("IPhone_11_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-11-pro-max",
  }),
  known({
    slug: "iphone-12-mini", name: "iPhone 12 mini", generation: "12", releaseDate: "2020-11-13",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(64, 729, 699), k(128, 779, 749), k(256, 879, 849)],
    colors: ["Black", "White", "(PRODUCT)RED", "Green", "Blue", "Purple"],
    notes: "Launch full price was unlocked; $30-lower prices required AT&T/Verizon activation. Purple added April 2021.",
    sources: [wiki("IPhone_12"), SWAPPA_INDEX], swappaSlug: "apple-iphone-12-mini",
  }),
  known({
    slug: "iphone-12", name: "iPhone 12", generation: "12", releaseDate: "2020-10-23",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(64, 829, 799), k(128, 879, 849), k(256, 979, 949)],
    colors: ["Black", "White", "(PRODUCT)RED", "Green", "Blue", "Purple"],
    notes: "Launch full price was unlocked; $30-lower prices required AT&T/Verizon activation. Purple added April 2021.",
    sources: [wiki("IPhone_12"), SWAPPA_INDEX], swappaSlug: "apple-iphone-12",
  }),
  known({
    slug: "iphone-12-pro", name: "iPhone 12 Pro", generation: "12", releaseDate: "2020-10-23",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 999), k(256, 1099), k(512, 1299)],
    colors: ["Graphite", "Silver", "Gold", "Pacific Blue"],
    sources: [wiki("IPhone_12_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-12-pro",
  }),
  known({
    slug: "iphone-12-pro-max", name: "iPhone 12 Pro Max", generation: "12", releaseDate: "2020-11-13",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 1099), k(256, 1199), k(512, 1399)],
    colors: ["Graphite", "Silver", "Gold", "Pacific Blue"],
    sources: [wiki("IPhone_12_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-12-pro-max",
  }),
  known({
    slug: "iphone-13-mini", name: "iPhone 13 mini", generation: "13", releaseDate: "2021-09-24",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 699), k(256, 799), k(512, 999)],
    colors: ["Pink", "Blue", "Midnight", "Starlight", "(PRODUCT)RED", "Green"],
    notes: "Green added March 2022.",
    sources: [wiki("IPhone_13"), SWAPPA_INDEX], swappaSlug: "apple-iphone-13-mini",
  }),
  known({
    slug: "iphone-13", name: "iPhone 13", generation: "13", releaseDate: "2021-09-24",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 799), k(256, 899), k(512, 1099)],
    colors: ["Pink", "Blue", "Midnight", "Starlight", "(PRODUCT)RED", "Green"],
    notes: "Green added March 2022.",
    sources: [wiki("IPhone_13"), SWAPPA_INDEX], swappaSlug: "apple-iphone-13",
  }),
  known({
    slug: "iphone-13-pro", name: "iPhone 13 Pro", generation: "13", releaseDate: "2021-09-24",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 999), k(256, 1099), k(512, 1299), k(1024, 1499)],
    colors: ["Graphite", "Gold", "Silver", "Sierra Blue", "Alpine Green"],
    notes: "Alpine Green added March 2022.",
    sources: [wiki("IPhone_13_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-13-pro",
  }),
  known({
    slug: "iphone-13-pro-max", name: "iPhone 13 Pro Max", generation: "13", releaseDate: "2021-09-24",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 1099), k(256, 1199), k(512, 1399), k(1024, 1599)],
    colors: ["Graphite", "Gold", "Silver", "Sierra Blue", "Alpine Green"],
    notes: "Alpine Green added March 2022.",
    sources: [wiki("IPhone_13_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-13-pro-max",
  }),
  known({
    slug: "iphone-se-3", name: "iPhone SE (3rd generation)", generation: "SE", releaseDate: "2022-03-18",
    displayType: "LCD", biometrics: "TOUCH_ID", discontinued: true,
    storage: [k(64, 429), k(128, 479), k(256, 579)],
    colors: ["Midnight", "Starlight", "(PRODUCT)RED"],
    sources: [wiki("IPhone_SE_(3rd_generation)"), SWAPPA_INDEX], swappaSlug: "apple-iphone-se-3rd-gen-2022",
  }),
  known({
    slug: "iphone-14", name: "iPhone 14", generation: "14", releaseDate: "2022-09-16",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 799), k(256, 899), k(512, 1099)],
    colors: ["Midnight", "Purple", "Starlight", "(PRODUCT)RED", "Blue", "Yellow"],
    notes: "US models are eSIM-only. Yellow added March 2023.",
    sources: [wiki("IPhone_14"), SWAPPA_INDEX], swappaSlug: "apple-iphone-14",
  }),
  known({
    slug: "iphone-14-plus", name: "iPhone 14 Plus", generation: "14", releaseDate: "2022-10-07",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 899), k(256, 999), k(512, 1199)],
    colors: ["Midnight", "Purple", "Starlight", "(PRODUCT)RED", "Blue", "Yellow"],
    notes: "US models are eSIM-only. Yellow added March 2023.",
    sources: [wiki("IPhone_14"), SWAPPA_INDEX], swappaSlug: "apple-iphone-14-plus",
  }),
  known({
    slug: "iphone-14-pro", name: "iPhone 14 Pro", generation: "14", releaseDate: "2022-09-16",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 999), k(256, 1099), k(512, 1299), k(1024, 1499)],
    colors: ["Space Black", "Silver", "Gold", "Deep Purple"],
    notes: "US models are eSIM-only.",
    sources: [wiki("IPhone_14_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-14-pro",
  }),
  known({
    slug: "iphone-14-pro-max", name: "iPhone 14 Pro Max", generation: "14", releaseDate: "2022-09-16",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 1099), k(256, 1199), k(512, 1399), k(1024, 1599)],
    colors: ["Space Black", "Silver", "Gold", "Deep Purple"],
    notes: "US models are eSIM-only.",
    sources: [wiki("IPhone_14_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-14-pro-max",
  }),
  known({
    slug: "iphone-15", name: "iPhone 15", generation: "15", releaseDate: "2023-09-22",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 799), k(256, 899), k(512, 1099)],
    colors: ["Black", "Blue", "Green", "Yellow", "Pink"],
    sources: [wiki("IPhone_15"), SWAPPA_INDEX], swappaSlug: "apple-iphone-15",
  }),
  known({
    slug: "iphone-15-plus", name: "iPhone 15 Plus", generation: "15", releaseDate: "2023-09-22",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 899), k(256, 999), k(512, 1199)],
    colors: ["Black", "Blue", "Green", "Yellow", "Pink"],
    sources: [wiki("IPhone_15"), SWAPPA_INDEX], swappaSlug: "apple-iphone-15-plus",
  }),
  known({
    slug: "iphone-15-pro", name: "iPhone 15 Pro", generation: "15", releaseDate: "2023-09-22",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 999), k(256, 1099), k(512, 1299), k(1024, 1499)],
    colors: ["Black Titanium", "White Titanium", "Blue Titanium", "Natural Titanium"],
    sources: [wiki("IPhone_15_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-15-pro",
  }),
  known({
    slug: "iphone-15-pro-max", name: "iPhone 15 Pro Max", generation: "15", releaseDate: "2023-09-22",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(256, 1199), k(512, 1399), k(1024, 1599)],
    colors: ["Black Titanium", "White Titanium", "Blue Titanium", "Natural Titanium"],
    sources: [wiki("IPhone_15_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-15-pro-max",
  }),
  known({
    slug: "iphone-16", name: "iPhone 16", generation: "16", releaseDate: "2024-09-20",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: null,
    storage: [k(128, 799), k(256, 899), k(512, 1099)],
    colors: ["Black", "White", "Pink", "Teal", "Ultramarine"],
    sources: [wiki("IPhone_16"), SWAPPA_INDEX], swappaSlug: "apple-iphone-16",
  }),
  known({
    slug: "iphone-16-plus", name: "iPhone 16 Plus", generation: "16", releaseDate: "2024-09-20",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: null,
    storage: [k(128, 899), k(256, 999), k(512, 1199)],
    colors: ["Black", "White", "Pink", "Teal", "Ultramarine"],
    sources: [wiki("IPhone_16"), SWAPPA_INDEX], swappaSlug: "apple-iphone-16-plus",
  }),
  known({
    slug: "iphone-16-pro", name: "iPhone 16 Pro", generation: "16", releaseDate: "2024-09-20",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(128, 999), k(256, 1099), k(512, 1299), k(1024, 1499)],
    colors: ["Black Titanium", "White Titanium", "Natural Titanium", "Desert Titanium"],
    sources: [wiki("IPhone_16_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-16-pro",
  }),
  known({
    slug: "iphone-16-pro-max", name: "iPhone 16 Pro Max", generation: "16", releaseDate: "2024-09-20",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: true,
    storage: [k(256, 1199), k(512, 1399), k(1024, 1599)],
    colors: ["Black Titanium", "White Titanium", "Natural Titanium", "Desert Titanium"],
    sources: [wiki("IPhone_16_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-16-pro-max",
  }),
  known({
    slug: "iphone-16e", name: "iPhone 16e", generation: "16", releaseDate: "2025-02-28",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: null,
    storage: [k(128, 599), k(256, 699), k(512, 899)],
    colors: ["Black", "White"],
    sources: [wiki("IPhone_16e"), SWAPPA_INDEX], swappaSlug: "apple-iphone-16e",
  }),
  known({
    slug: "iphone-17", name: "iPhone 17", generation: "17", releaseDate: "2025-09-19",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: null,
    storage: [k(256, 799), k(512, 999)],
    colors: ["Black", "White", "Mist Blue", "Sage", "Lavender"],
    sources: [wiki("IPhone_17"), SWAPPA_INDEX], swappaSlug: "apple-iphone-17",
  }),
  known({
    slug: "iphone-air", name: "iPhone Air", generation: "17", releaseDate: "2025-09-19",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: null,
    storage: [k(256, 999), k(512, 1199), k(1024, 1399)],
    colors: ["Space Black", "Cloud White", "Light Gold", "Sky Blue"],
    notes: "Swappa lists 256GB/512GB/1TB (matches). eSIM-only.",
    sources: [wiki("IPhone_Air"), { name: "Swappa iPhone Air", url: "https://swappa.com/prices/apple-iphone-air", verification: "OBSERVED_THIRD_PARTY", accessed: "2026-11-03" }],
    swappaSlug: "apple-iphone-air",
  }),
  known({
    slug: "iphone-17-pro", name: "iPhone 17 Pro", generation: "17", releaseDate: "2025-09-19",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: null,
    storage: [k(256, 1099), k(512, 1299), k(1024, 1499)],
    colors: ["Silver", "Cosmic Orange", "Deep Blue"],
    notes: "MacRumors (2026-09-09) confirms 18 Pro is +$100 over 17 Pro base, consistent with $1,099.",
    sources: [wiki("IPhone_17_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-17-pro",
  }),
  known({
    slug: "iphone-17-pro-max", name: "iPhone 17 Pro Max", generation: "17", releaseDate: "2025-09-19",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: null,
    storage: [k(256, 1199), k(512, 1399), k(1024, 1599), k(2048, 1999)],
    colors: ["Silver", "Cosmic Orange", "Deep Blue"],
    sources: [wiki("IPhone_17_Pro"), SWAPPA_INDEX], swappaSlug: "apple-iphone-17-pro-max",
  }),
  {
    slug: "iphone-17e", name: "iPhone 17e", generation: "17", releaseDate: "2026-03-11",
    releaseVerification: "VERIFIED_SECONDARY",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: null,
    storageVerification: "VERIFIED_SECONDARY",
    storage: [
      { gb: 256, launchMsrpUsd: 599, msrpVerification: "VERIFIED_SECONDARY" },
      { gb: 512, launchMsrpUsd: 799, msrpVerification: "VERIFIED_SECONDARY" },
    ],
    colorVerification: "VERIFIED_SECONDARY",
    colors: ["Black", "White", "Soft Pink"],
    notes: "Announced 2026-03-02; pre-orders 2026-03-04. Swappa lists 256GB/512GB (matches).",
    sources: [
      { name: "Macworld — iPhone 17e release, specs, price", url: "https://www.macworld.com/article/2881175/iphone-17e-release-date-specs-features-price.html", verification: "VERIFIED_SECONDARY", accessed: "2026-11-03" },
      { name: "Swappa iPhone 17e", url: "https://swappa.com/prices/apple-iphone-17e", verification: "OBSERVED_THIRD_PARTY", accessed: "2026-11-03" },
    ],
    swappaSlug: "apple-iphone-17e",
  },
  {
    slug: "iphone-18-pro", name: "iPhone 18 Pro", generation: "18", releaseDate: null,
    releaseVerification: "UNKNOWN",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: false,
    storageVerification: "VERIFIED_SECONDARY",
    storage: [
      { gb: 256, launchMsrpUsd: 1199, msrpVerification: "VERIFIED_SECONDARY" },
      { gb: 512, launchMsrpUsd: null, msrpVerification: "UNKNOWN" },
      { gb: 1024, launchMsrpUsd: null, msrpVerification: "UNKNOWN" },
      { gb: 2048, launchMsrpUsd: null, msrpVerification: "UNKNOWN" },
    ],
    colorVerification: "UNKNOWN",
    colors: [],
    notes: "Announced 2026-09-09. 256GB base and a new 2TB tier confirmed by MacRumors; 512GB/1TB tiers inferred from 'above the previous 1TB ceiling' and need confirmation. Colors not yet established, so no SKUs are generated.",
    sources: [
      { name: "MacRumors — iPhone 18 Pro starts at $1,199", url: "https://www.macrumors.com/2026/09/09/iphone-18-pro-pricing/", verification: "VERIFIED_SECONDARY", accessed: "2026-11-03" },
      { name: "Apple Newsroom — iPhone 18 Pro (to verify)", url: "https://www.apple.com/newsroom/2026/09/apple-debuts-iphone-18-pro-and-iphone-18-pro-max/", verification: "UNKNOWN" },
    ],
    swappaSlug: "apple-iphone-18-pro",
  },
  {
    slug: "iphone-18-pro-max", name: "iPhone 18 Pro Max", generation: "18", releaseDate: null,
    releaseVerification: "UNKNOWN",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: false,
    storageVerification: "VERIFIED_SECONDARY",
    storage: [
      { gb: 256, launchMsrpUsd: 1299, msrpVerification: "VERIFIED_SECONDARY" },
      { gb: 512, launchMsrpUsd: null, msrpVerification: "UNKNOWN" },
      { gb: 1024, launchMsrpUsd: null, msrpVerification: "UNKNOWN" },
      { gb: 2048, launchMsrpUsd: null, msrpVerification: "UNKNOWN" },
    ],
    colorVerification: "UNKNOWN",
    colors: [],
    notes: "Announced 2026-09-09. Same storage caveats as 18 Pro. Colors not yet established.",
    sources: [
      { name: "MacRumors — iPhone 18 Pro Max starts at $1,299", url: "https://www.macrumors.com/2026/09/09/iphone-18-pro-pricing/", verification: "VERIFIED_SECONDARY", accessed: "2026-11-03" },
      { name: "Apple Newsroom — iPhone 18 Pro Max (to verify)", url: "https://www.apple.com/newsroom/2026/09/apple-debuts-iphone-18-pro-and-iphone-18-pro-max/", verification: "UNKNOWN" },
    ],
    swappaSlug: "apple-iphone-18-pro-max",
  },
  {
    slug: "iphone-duo", name: "iPhone Duo", generation: "18", releaseDate: null,
    releaseVerification: "UNKNOWN",
    displayType: "OLED", biometrics: "FACE_ID", discontinued: false,
    storageVerification: "VERIFIED_PRIMARY",
    storage: [
      { gb: 256, launchMsrpUsd: 1999, msrpVerification: "VERIFIED_SECONDARY" },
      { gb: 512, launchMsrpUsd: 2199, msrpVerification: "VERIFIED_SECONDARY" },
      { gb: 1024, launchMsrpUsd: 2599, msrpVerification: "VERIFIED_SECONDARY" },
      { gb: 2048, launchMsrpUsd: 3199, msrpVerification: "VERIFIED_SECONDARY" },
    ],
    colorVerification: "VERIFIED_PRIMARY",
    colors: ["Star White", "Night Sky"],
    notes: "Apple's first foldable. Storage and colors from Apple Newsroom (Malaysia edition). First-wave availability 2026-10-23; US inclusion in first wave not verified. US tier prices from MacObserver, pending Apple confirmation.",
    sources: [
      { name: "Apple Newsroom (MY) — Apple unveils iPhone Duo", url: "https://www.apple.com/my/newsroom/2026/09/apple-unveils-iphone-duo/", verification: "VERIFIED_PRIMARY", accessed: "2026-11-03" },
      { name: "MacObserver — iPhone Duo storage prices", url: "https://www.macobserver.com/tips/round-ups/iphone-duo-storage-prices-1999-2199-2599-3199-explained/", verification: "VERIFIED_SECONDARY", accessed: "2026-11-03" },
    ],
    swappaSlug: "apple-iphone-duo",
  },
];

/** Used-market observations read from Swappa on 2026-11-03 (prices "updated" 2026-11-01..03). */
export interface ResaleObservationSeed {
  modelSlug: string;
  storageGb?: number;
  avgUsd: number;
  note: string;
  url: string;
  observedAt: string;
}

const sw = (modelSlug: string, avgUsd: number, swappaSlug: string, storageGb?: number, note = "Swappa average price across listings (mixed condition/carrier)"): ResaleObservationSeed => ({
  modelSlug, avgUsd, storageGb, note, url: `https://swappa.com/prices/${swappaSlug}`, observedAt: "2026-11-02T00:00:00Z",
});

export const RESALE_OBSERVATIONS: ResaleObservationSeed[] = [
  sw("iphone-17-pro-max", 1182, "apple-iphone-17-pro-max"),
  sw("iphone-17-pro", 1092, "apple-iphone-17-pro"),
  sw("iphone-16-pro", 748, "apple-iphone-16-pro"),
  sw("iphone-16", 600, "apple-iphone-16"),
  sw("iphone-16-plus", 635, "apple-iphone-16-plus"),
  sw("iphone-16-pro-max", 832, "apple-iphone-16-pro-max"),
  sw("iphone-16e", 408, "apple-iphone-16e"),
  sw("iphone-15-pro-max", 658, "apple-iphone-15-pro-max"),
  sw("iphone-15-pro", 581, "apple-iphone-15-pro"),
  sw("iphone-15-plus", 480, "apple-iphone-15-plus"),
  sw("iphone-15", 457, "apple-iphone-15"),
  sw("iphone-14-pro-max", 567, "apple-iphone-14-pro-max"),
  sw("iphone-14-pro", 490, "apple-iphone-14-pro"),
  sw("iphone-14", 342, "apple-iphone-14"),
  sw("iphone-13-pro", 418, "apple-iphone-13-pro"),
  sw("iphone-13-pro-max", 459, "apple-iphone-13-pro-max"),
  sw("iphone-13-mini", 280, "apple-iphone-13-mini"),
  sw("iphone-13", 287, "apple-iphone-13"),
  sw("iphone-se-3", 154, "apple-iphone-se-3rd-gen-2022"),
  sw("iphone-12", 210, "apple-iphone-12"),
  sw("iphone-11", 184, "apple-iphone-11"),
  sw("iphone-17e", 488, "apple-iphone-17e", 256, "Swappa average SALE price, 256GB"),
  sw("iphone-17e", 636, "apple-iphone-17e", 512, "Swappa average SALE price, 512GB"),
  sw("iphone-air", 698, "apple-iphone-air", 256, "Swappa average SALE price, 256GB"),
  sw("iphone-air", 766, "apple-iphone-air", 512, "Swappa average SALE price, 512GB"),
  sw("iphone-air", 838, "apple-iphone-air", 1024, "Swappa average SALE price, 1TB"),
  sw("iphone-18-pro", 1220, "apple-iphone-18-pro", undefined, "Swappa average price; thin data (only 2TB listings at time of reading)"),
  sw("iphone-18-pro-max", 1392, "apple-iphone-18-pro-max", undefined, "Swappa average price; thin data, no per-storage breakdown"),
  sw("iphone-duo", 3047, "apple-iphone-duo", undefined, "Swappa average price; thin data, no per-storage breakdown"),
];

export const CARRIERS = [
  ["UNLOCKED", "Factory unlocked"],
  ["ATT", "AT&T"],
  ["VERIZON", "Verizon"],
  ["TMOBILE", "T-Mobile"],
  ["USCELLULAR", "US Cellular"],
  ["OTHER", "Other carrier"],
  ["UNKNOWN", "Not sure"],
] as const;
