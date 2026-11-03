/**
 * Initial Sour Buy pricing rules.
 *
 * These are BUSINESS ASSUMPTIONS chosen as a starting point — not market facts.
 * Every repair cost is seeded with validated=false so the admin can see which
 * numbers still need real-world confirmation.
 */
import type { DefectDef, RuleSetParams, RepairRuleSeed } from "../lib/pricing/types";

export const DEFECTS: DefectDef[] = [
  // ---- Front / display: one display-assembly replacement fixes all of these,
  // so they share an exclusive group and only the most expensive one counts.
  { code: "FRONT_GLASS_SCRATCHES", name: "Scratches on front glass", region: "FRONT", kind: "COSMETIC", exclusiveGroup: null, supersededBy: ["FRONT_DISPLAY"], blocksAutoQuote: false },
  { code: "FRONT_GLASS_CRACKED_DISPLAY_OK", name: "Cracked front glass — display works normally", region: "FRONT", kind: "COSMETIC", exclusiveGroup: "FRONT_DISPLAY", supersededBy: [], blocksAutoQuote: false },
  { code: "FRONT_GLASS_CRACKED_DISPLAY_DEFECTS", name: "Cracked glass with display problems", region: "FRONT", kind: "FUNCTIONAL", exclusiveGroup: "FRONT_DISPLAY", supersededBy: [], blocksAutoQuote: false },
  { code: "DISPLAY_DEAD", name: "Display is dead / no image", region: "FRONT", kind: "FUNCTIONAL", exclusiveGroup: "FRONT_DISPLAY", supersededBy: [], blocksAutoQuote: false },
  { code: "TOUCH_FAILURE", name: "Touchscreen doesn't respond everywhere", region: "FRONT", kind: "FUNCTIONAL", exclusiveGroup: "FRONT_DISPLAY", supersededBy: [], blocksAutoQuote: false },
  { code: "DISPLAY_DISCOLORATION", name: "Display discoloration", region: "FRONT", kind: "FUNCTIONAL", exclusiveGroup: "FRONT_DISPLAY", supersededBy: [], blocksAutoQuote: false },
  { code: "DISPLAY_LINES", name: "Vertical or horizontal lines", region: "FRONT", kind: "FUNCTIONAL", exclusiveGroup: "FRONT_DISPLAY", supersededBy: [], blocksAutoQuote: false },
  { code: "DEAD_PIXELS", name: "Dead pixels or black spots", region: "FRONT", kind: "FUNCTIONAL", exclusiveGroup: "FRONT_DISPLAY", supersededBy: [], blocksAutoQuote: false },
  { code: "SCREEN_BURN_IN", name: "Screen burn-in", region: "FRONT", kind: "FUNCTIONAL", exclusiveGroup: "FRONT_DISPLAY", supersededBy: [], blocksAutoQuote: false },
  // ---- Back / cameras
  { code: "BACK_GLASS_CRACKED", name: "Cracked back glass", region: "BACK", kind: "COSMETIC", exclusiveGroup: null, supersededBy: [], blocksAutoQuote: false },
  { code: "CAMERA_LENS_CRACKED", name: "Cracked camera lens cover", region: "CAMERAS", kind: "COSMETIC", exclusiveGroup: null, supersededBy: [], blocksAutoQuote: false },
  { code: "CAMERA_FAILURE", name: "Camera doesn't work properly", region: "CAMERAS", kind: "FUNCTIONAL", exclusiveGroup: null, supersededBy: [], blocksAutoQuote: false },
  // ---- Frame
  { code: "FRAME_DENTS", name: "Dents or dings on the frame", region: "SIDES", kind: "COSMETIC", exclusiveGroup: "FRAME", supersededBy: [], blocksAutoQuote: false },
  { code: "FRAME_BENT", name: "Bent frame", region: "SIDES", kind: "FUNCTIONAL", exclusiveGroup: "FRAME", supersededBy: [], blocksAutoQuote: false },
  // ---- Components
  { code: "BUTTON_FAILURE", name: "Button problems", region: "SIDES", kind: "FUNCTIONAL", exclusiveGroup: null, supersededBy: [], blocksAutoQuote: false },
  { code: "CHARGING_PORT", name: "Charging port problems", region: "BOTTOM", kind: "FUNCTIONAL", exclusiveGroup: null, supersededBy: [], blocksAutoQuote: false },
  { code: "SPEAKER_MIC", name: "Speaker or microphone issues", region: "BOTTOM", kind: "FUNCTIONAL", exclusiveGroup: null, supersededBy: [], blocksAutoQuote: false },
  { code: "CELLULAR_FAILURE", name: "No cellular signal / service", region: "INTERNAL", kind: "FUNCTIONAL", exclusiveGroup: null, supersededBy: [], blocksAutoQuote: false },
  { code: "FACE_ID_FAILURE", name: "Face ID doesn't work", region: "FRONT", kind: "FUNCTIONAL", exclusiveGroup: null, supersededBy: [], blocksAutoQuote: false },
  { code: "WATER_EXPOSURE", name: "Recent water exposure", region: "INTERNAL", kind: "FUNCTIONAL", exclusiveGroup: null, supersededBy: [], blocksAutoQuote: false },
  // A phone that won't power on can't be priced honestly by a form.
  { code: "NO_POWER", name: "Won't turn on", region: "INTERNAL", kind: "FUNCTIONAL", exclusiveGroup: null, supersededBy: [], blocksAutoQuote: true },
];

/** Default (all-model) repair estimates. Per-model rows override these. */
export const REPAIR_RULES: RepairRuleSeed[] = [
  { defectCode: "FRONT_GLASS_SCRATCHES", type: "FIXED", amount: 2500 },
  { defectCode: "FRONT_GLASS_CRACKED_DISPLAY_OK", type: "FIXED", amount: 7500 }, // glass-only refurbishment estimate
  { defectCode: "FRONT_GLASS_CRACKED_DISPLAY_DEFECTS", type: "PERCENT", amount: 0.38, minCents: 7000, maxCents: 38000 },
  { defectCode: "DISPLAY_DEAD", type: "PERCENT", amount: 0.38, minCents: 7000, maxCents: 38000 },
  { defectCode: "TOUCH_FAILURE", type: "PERCENT", amount: 0.38, minCents: 7000, maxCents: 38000 },
  { defectCode: "DISPLAY_DISCOLORATION", type: "PERCENT", amount: 0.38, minCents: 7000, maxCents: 38000 },
  { defectCode: "DISPLAY_LINES", type: "PERCENT", amount: 0.38, minCents: 7000, maxCents: 38000 },
  { defectCode: "DEAD_PIXELS", type: "PERCENT", amount: 0.38, minCents: 7000, maxCents: 38000 },
  { defectCode: "SCREEN_BURN_IN", type: "PERCENT", amount: 0.38, minCents: 7000, maxCents: 38000 },
  { defectCode: "BACK_GLASS_CRACKED", type: "FIXED", amount: 9000 },
  { defectCode: "CAMERA_LENS_CRACKED", type: "FIXED", amount: 3500 },
  { defectCode: "CAMERA_FAILURE", type: "PERCENT", amount: 0.18, minCents: 5000, maxCents: 25000 },
  { defectCode: "FRAME_DENTS", type: "FIXED", amount: 4000 },
  { defectCode: "FRAME_BENT", type: "PERCENT", amount: 0.3, minCents: 8000, maxCents: 30000 },
  { defectCode: "BUTTON_FAILURE", type: "FIXED", amount: 4500 },
  { defectCode: "CHARGING_PORT", type: "FIXED", amount: 5500 },
  { defectCode: "SPEAKER_MIC", type: "FIXED", amount: 4500 },
  { defectCode: "CELLULAR_FAILURE", type: "PERCENT", amount: 0.25, minCents: 6000, maxCents: 30000 },
  { defectCode: "FACE_ID_FAILURE", type: "PERCENT", amount: 0.3, minCents: 6000, maxCents: 35000 },
  { defectCode: "WATER_EXPOSURE", type: "PERCENT", amount: 0.2, minCents: 4000, maxCents: 25000 },
];

/** Rule set v1 — cost-plus (retired 2026-11-03, kept for history and tests). */
export const RULE_SET_V1: RuleSetParams = {
  conditionMultipliers: { EXCELLENT: 1.03, GREAT: 1.0, GOOD: 0.9, FAIR: 0.78 },
  batteryDeductions: {
    BELOW_85: { type: "FIXED", amount: 6500 },
    "85_89": { type: "FIXED", amount: 3000 },
    "90_93": { type: "FIXED", amount: 1000 },
    "94_95": { type: "FIXED", amount: 0 },
    "96_99": { type: "FIXED", amount: 0 },
    "100": { type: "FIXED", amount: 0 },
    UNKNOWN: { type: "FIXED", amount: 1500 },
  },
  carrierLock: {
    UNLOCKED: { type: "FIXED", amount: 0 },
    LOCKED: { type: "PERCENT", amount: 0.1, minCents: 2000 },
    UNKNOWN: { type: "PERCENT", amount: 0.05, minCents: 1000 },
  },
  storageValueRetention: 0.35,
  resaleFeePct: 0.09,
  shippingHandlingCents: 1800,
  returnsReservePct: 0.04,
  riskReservePct: 0.02,
  targetMarginPct: 0.15,
  minProfitCents: 2500,
  minOfferCents: 500,
  fulfillment: {
    DROPOFF: { pct: 0.09, minPct: 0.07, maxPct: 0.12 },
    COURIER: { pct: 0.13, minPct: 0.09, maxPct: 0.17 },
  },
  quoteValidDays: 14,
};

/**
 * Rule set v2 — Brandon's market-percent model (2026-11-03):
 * standard mail-in 20% below market, same-day drop-off 33% below, courier 38% below.
 * Repairs, battery and carrier-lock deductions still come off each offer.
 */
export const RULE_SET_V2: RuleSetParams = {
  ...RULE_SET_V1,
  pricingModel: "MARKET_PERCENT",
  marketPercent: { standard: 0.2, dropoff: 0.33, courier: 0.38 },
  minProfitCents: 2500,
};
