/**
 * What the nightly check does with a newly worked-out market value. Pure, so every rule is tested.
 *
 *  - A value Brandon typed in himself (locked) is never touched.
 *  - Tiny wobbles are ignored, so the "Market data, <date>" line only moves when the price does.
 *  - Day-to-day drift from the SAME source applies on its own, up to a limit.
 *  - Anything else waits for Brandon: a first value, a switch to a different source, a big swing,
 *    or a value that's currently hidden.
 */
import type { MarketOrigin } from "../market-label";

export interface MarketRules {
  /** apply same-source changes automatically */
  autoApply: boolean;
  /** largest automatic change, as a share of the current value (0.15 = 15%) */
  maxAutoChangePct: number;
  /** ignore changes smaller than this share… */
  minChangePct: number;
  /** …or smaller than this many cents, whichever is larger */
  minChangeCents: number;
}

export const DEFAULT_RULES: MarketRules = { autoApply: true, maxAutoChangePct: 0.15, minChangePct: 0.02, minChangeCents: 500 };

export interface CurrentValue {
  cents: number;
  origin: MarketOrigin;
  sourceId: string | null;
  approved: boolean;
  locked: boolean;
}

export interface Candidate {
  cents: number;
  origin: "FEED" | "FORMULA";
  sourceId: string | null;
}

export type Decision =
  | { action: "NONE"; reason: string }
  | { action: "APPLY"; reason: string }
  | { action: "PROPOSE"; reason: string };

export function decide(current: CurrentValue | null, next: Candidate, rules: MarketRules): Decision {
  if (!current) return { action: "PROPOSE", reason: "First market value for this storage size" };
  if (current.locked) return { action: "NONE", reason: "You set this one by hand" };
  if (!current.approved) return { action: "PROPOSE", reason: "Hidden right now — approve to show it" };
  const delta = next.cents - current.cents;
  if (Math.abs(delta) < Math.max(rules.minChangeCents, current.cents * rules.minChangePct)) return { action: "NONE", reason: "Change too small to matter" };
  const sameSource = current.origin === next.origin && (current.sourceId ?? null) === (next.sourceId ?? null);
  if (!sameSource)
    return {
      action: "PROPOSE",
      reason: next.origin === "FEED" ? "Switching to your price source" : current.origin === "FEED" ? "Your price source stopped listing it; automatic estimate instead" : "Switching to the automatic estimate",
    };
  const pct = Math.abs(delta) / current.cents;
  if (!rules.autoApply) return { action: "PROPOSE", reason: "Automatic updates are off" };
  if (pct > rules.maxAutoChangePct) return { action: "PROPOSE", reason: `Moved ${Math.round(pct * 100)}% — more than your ${Math.round(rules.maxAutoChangePct * 100)}% limit` };
  return { action: "APPLY", reason: `Moved ${delta > 0 ? "up" : "down"} ${Math.round(pct * 1000) / 10}%` };
}
