/** Market-value settings as stored in app.settings, with safe defaults and range checks. */
import { DEFAULT_FORMULA, type FormulaParams } from "./formula";
import { DEFAULT_RULES, type MarketRules } from "./decide";

export interface FormulaSettings {
  enabled: boolean;
  default: FormulaParams;
  /** per manufacturer slug (Samsung phones lose value faster than iPhones), plus "<slug>-tablet" for that maker's tablets (e.g. "apple-tablet" for iPads) */
  byManufacturer: Record<string, FormulaParams>;
}

export const DEFAULT_FORMULA_SETTINGS: FormulaSettings = {
  enabled: true,
  default: DEFAULT_FORMULA,
  // Samsung flagships lose value faster than iPhones. A cautious first guess (not fitted to data yet):
  // refit it in admin once some Galaxy values are approved.
  byManufacturer: {
    samsung: { start: 0.8, annual: 0.72, storageShare: 0.5, floor: 0.06 },
    // Tablets, also first guesses and meant to land a little under typical used prices: refit them in admin once
    // some tablet values are approved. Migration 0012 stores these same numbers.
    "apple-tablet": { start: 0.9, annual: 0.84, storageShare: 0.4, floor: 0.1 },
    "samsung-tablet": { start: 0.8, annual: 0.8, storageShare: 0.4, floor: 0.06 },
  },
};

const num = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= lo && n <= hi ? n : fallback;
};

export function cleanFormula(v: unknown, fallback: FormulaParams = DEFAULT_FORMULA): FormulaParams {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    start: num(o.start, 0.2, 1.2, fallback.start),
    annual: num(o.annual, 0.3, 1, fallback.annual),
    storageShare: num(o.storageShare, 0, 1, fallback.storageShare),
    floor: num(o.floor, 0, 0.5, fallback.floor),
  };
}

export function cleanFormulaSettings(v: unknown): FormulaSettings {
  if (!v || typeof v !== "object") return DEFAULT_FORMULA_SETTINGS;
  const o = v as Record<string, unknown>;
  const def = cleanFormula(o.default);
  const by: Record<string, FormulaParams> = {};
  if (o.byManufacturer && typeof o.byManufacturer === "object")
    for (const [k, p] of Object.entries(o.byManufacturer as Record<string, unknown>)) if (/^[a-z0-9-]{2,30}$/.test(k)) by[k] = cleanFormula(p, def);
  return { enabled: o.enabled !== false, default: def, byManufacturer: by };
}

export function cleanRules(v: unknown): MarketRules {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    autoApply: o.autoApply !== false,
    maxAutoChangePct: num(o.maxAutoChangePct, 0, 1, DEFAULT_RULES.maxAutoChangePct),
    minChangePct: num(o.minChangePct, 0, 0.5, DEFAULT_RULES.minChangePct),
    minChangeCents: Math.round(num(o.minChangeCents, 0, 100_00, DEFAULT_RULES.minChangeCents)),
  };
}

export const formulaFor = (s: FormulaSettings, manufacturer: string): FormulaParams => s.byManufacturer[manufacturer] ?? s.default;
