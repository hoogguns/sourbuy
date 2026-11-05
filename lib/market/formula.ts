/**
 * The automatic market-value estimate: what a phone in Great condition sells for used, worked out
 * from its US launch price and its age. No outside data, so nothing to license or scrape.
 *
 *   value = r(age) × (base launch price + storageShare × (this tier's launch price − base launch price))
 *   r(age) = max(floor, start × annual^years)       years counted in whole months, so values move monthly
 *
 * Storage gets its own share because the used market pays back only part of Apple's storage upcharge
 * (a 2TB phone launched $800 above 256GB but resells for about $330 more).
 */
export interface FormulaParams {
  /** share of launch price a nearly new phone resells for (1.0 = 100%) */
  start: number;
  /** share kept each further year (0.78 = loses 22% a year) */
  annual: number;
  /** share of the launch-price storage upcharge that survives into resale */
  storageShare: number;
  /** never estimate below this share of launch price */
  floor: number;
}

/**
 * Starting numbers, checked against the 38 iPhone 11–17 market values imported on 2026-11-03: typical
 * miss 8%, leaning low (a buyer would rather under- than over-estimate). Admin can refit them.
 */
export const DEFAULT_FORMULA: FormulaParams = { start: 1.0, annual: 0.78, storageShare: 0.5, floor: 0.08 };

export interface FormulaTier {
  gb: number;
  launchMsrpCents: number | null;
}

/** Whole months between two dates (negative if `release` is in the future). */
export function monthsSince(release: Date, today: Date): number {
  const m = (today.getUTCFullYear() - release.getUTCFullYear()) * 12 + (today.getUTCMonth() - release.getUTCMonth());
  return today.getUTCDate() < release.getUTCDate() ? m - 1 : m;
}

export function retention(p: FormulaParams, months: number): number {
  return Math.max(p.floor, p.start * Math.pow(p.annual, Math.max(0, months) / 12));
}

/** The launch price the storage premium is measured from: the cheapest tier with a known price. */
function baseTier(tiers: FormulaTier[]): FormulaTier | null {
  const known = tiers.filter((t) => t.launchMsrpCents !== null).sort((a, b) => a.gb - b.gb);
  return known[0] ?? null;
}

/** Effective launch price for one tier after the storage share. null when we can't say. */
export function effectiveLaunch(p: FormulaParams, tiers: FormulaTier[], gb: number): number | null {
  const base = baseTier(tiers);
  const tier = tiers.find((t) => t.gb === gb);
  if (!base || !tier || tier.launchMsrpCents === null) return null;
  return base.launchMsrpCents! + p.storageShare * (tier.launchMsrpCents - base.launchMsrpCents!);
}

/** Whole-dollar estimate in cents, or null (unknown launch price, unreleased phone, missing date). */
export function formulaValue(p: FormulaParams, release: Date | null, tiers: FormulaTier[], gb: number, today: Date): number | null {
  if (!release) return null;
  const months = monthsSince(release, today);
  if (months < 0) return null;
  const eff = effectiveLaunch(p, tiers, gb);
  if (eff === null) return null;
  return Math.max(100, Math.round((retention(p, months) * eff) / 100) * 100);
}

/**
 * Suggest start/annual from values Brandon already trusts: a straight-line fit of
 * ln(value ÷ effective launch price) against age in years. Needs a spread of ages to mean anything.
 */
export function fitFormula(
  points: { months: number; valueCents: number; effLaunchCents: number }[],
  keep: FormulaParams
): { params: FormulaParams; n: number; typicalErrorPct: number } | null {
  const usable = points.filter((x) => x.months >= 0 && x.valueCents > 0 && x.effLaunchCents > 0);
  if (usable.length < 6) return null;
  const xs = usable.map((x) => x.months / 12);
  const ys = usable.map((x) => Math.log(x.valueCents / x.effLaunchCents));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  if (sxx < 0.5) return null; // every phone about the same age: the slope would be noise
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx;
  const intercept = my - slope * mx;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const params: FormulaParams = { ...keep, start: round3(clamp(Math.exp(intercept), 0.3, 1.2)), annual: round3(clamp(Math.exp(slope), 0.4, 1)) };
  const errs = usable.map((x) => Math.abs(retention(params, x.months) * x.effLaunchCents - x.valueCents) / x.valueCents).sort((a, b) => a - b);
  return { params, n: usable.length, typicalErrorPct: round3(errs[Math.floor(errs.length / 2)]) };
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;
