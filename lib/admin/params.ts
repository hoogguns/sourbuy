import type { Adjustment, BatteryBucket, Condition, LockStatus, RuleSetParams } from "../pricing/types";
import { BATTERY_BUCKETS, CONDITIONS } from "../pricing/types";

export const LOCKS: LockStatus[] = ["UNLOCKED", "LOCKED", "UNKNOWN"];

const num = (v: string | undefined) => (v === undefined || v.trim() === "" ? NaN : Number(v.replace(/[$,%\s]/g, "")));

/** Admin form ↔ rule-set params. Percents are entered as whole numbers (20 = 20%), money as dollars. */
export function paramsFromForm(prev: RuleSetParams, f: Record<string, string>): { params: RuleSetParams } | { error: string } {
  const pct = (k: string) => num(f[k]) / 100;
  const standard = pct("standardPct"), dropoff = pct("dropoffPct"), courier = pct("courierPct");
  for (const [label, v] of [["Mail-in", standard], ["Drop-off", dropoff], ["Courier", courier]] as const)
    if (!Number.isFinite(v) || v < 0 || v >= 0.9) return { error: `${label} % must be between 0 and 90.` };
  if (!(standard <= dropoff && dropoff <= courier))
    return { error: "Keep mail-in ≤ drop-off ≤ courier, so same-day never pays more than mail-in and drop-off pays at least as much as courier." };

  const minMargin = Math.round(num(f.minMarginUsd) * 100);
  const minOffer = Math.round(num(f.minOfferUsd) * 100);
  const days = num(f.quoteValidDays);
  if (!Number.isFinite(minMargin) || minMargin < 0 || minMargin > 100_000) return { error: "Minimum margin must be $0–$1,000." };
  if (!Number.isFinite(minOffer) || minOffer < 100 || minOffer > 100_000) return { error: "Minimum offer must be $1–$1,000." };
  if (!Number.isInteger(days) || days < 1 || days > 60) return { error: "Quotes must be valid for 1–60 days." };

  const conditionMultipliers = {} as Record<Condition, number>;
  for (const c of CONDITIONS) {
    const m = num(f[`cond_${c}`]) / 100;
    if (!Number.isFinite(m) || m < 0.3 || m > 1.3) return { error: `${c} condition must be 30–130% of market value.` };
    conditionMultipliers[c] = Math.round(m * 10000) / 10000;
  }

  const adj = (prefix: string, label: string): Adjustment | string => {
    const type = f[`${prefix}_type`] === "PERCENT" ? "PERCENT" : "FIXED";
    const amount = num(f[`${prefix}_amount`]);
    if (!Number.isFinite(amount) || amount < 0) return `${label}: enter 0 or more.`;
    if (type === "PERCENT" && amount > 90) return `${label}: percent must be 90 or less.`;
    const minRaw = f[`${prefix}_min`]?.trim();
    const minCents = minRaw ? Math.round(num(minRaw) * 100) : undefined;
    if (minCents !== undefined && (!Number.isFinite(minCents) || minCents < 0)) return `${label}: minimum must be a dollar amount.`;
    return type === "PERCENT"
      ? { type, amount: Math.round(amount * 100) / 10000, ...(minCents ? { minCents } : {}) }
      : { type, amount: Math.round(amount * 100) };
  };
  const batteryDeductions = {} as Record<BatteryBucket, Adjustment>;
  for (const b of BATTERY_BUCKETS) {
    const a = adj(`bat_${b}`, `Battery ${b}`);
    if (typeof a === "string") return { error: a };
    batteryDeductions[b] = a;
  }
  const carrierLock = {} as Record<LockStatus, Adjustment>;
  for (const l of LOCKS) {
    const a = adj(`lock_${l}`, `Carrier lock ${l}`);
    if (typeof a === "string") return { error: a };
    carrierLock[l] = a;
  }

  return {
    params: {
      ...prev,
      pricingModel: "MARKET_PERCENT",
      marketPercent: { standard, dropoff, courier },
      minProfitCents: minMargin,
      minOfferCents: minOffer,
      quoteValidDays: days,
      conditionMultipliers,
      batteryDeductions,
      carrierLock,
    },
  };
}

/** Display helpers for the form's default values. */
export const pctOut = (v: number | undefined) => (v === undefined ? "" : String(Math.round(v * 10000) / 100));
export const usdOut = (cents: number | undefined) => (cents === undefined ? "" : String(cents / 100));
export const adjAmountOut = (a: Adjustment) => (a.type === "PERCENT" ? pctOut(a.amount) : usdOut(a.amount));
