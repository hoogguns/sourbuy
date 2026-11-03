/**
 * Sour Buy pricing engine — pure, deterministic, server-only by convention.
 *
 *   expected resale proceeds
 *   − expected repairs − battery − carrier lock
 *   − resale fees − shipping/handling − returns reserve − risk reserve
 *   − target contribution margin (never below the profit floor)
 *   = standard mail-in offer
 *   then same-day fulfillment reductions are applied on top.
 *
 * All money is integer cents. Offers round DOWN to whole dollars.
 */
import type {
  Adjustment,
  BreakdownLine,
  DefectDef,
  PricingContext,
  PricingResult,
  QuoteInput,
  RepairRule,
} from "./types";

const floorDollars = (cents: number) => Math.max(0, Math.floor(cents / 100) * 100);

export function applyAdjustment(adj: Adjustment, resaleCents: number): number {
  let cents = adj.type === "FIXED" ? adj.amount : Math.round(resaleCents * adj.amount);
  if (adj.minCents !== undefined) cents = Math.max(cents, adj.minCents);
  if (adj.maxCents !== undefined) cents = Math.min(cents, adj.maxCents);
  return Math.max(0, Math.round(cents));
}

/** Model-specific rule beats the all-model default. */
export function pickRepairRule(rules: RepairRule[], defectCode: string, modelId: string): RepairRule | undefined {
  return (
    rules.find((r) => r.defectCode === defectCode && r.modelId === modelId) ??
    rules.find((r) => r.defectCode === defectCode && r.modelId === null)
  );
}

/**
 * Turn a raw defect selection into the set we actually charge for.
 * Guards against double deductions in two ways:
 *  1. exclusive groups — one repair fixes everything in the group; keep the costliest
 *  2. supersededBy — e.g. front scratches are moot if the front display is replaced
 */
export function resolveDefects(
  selected: string[],
  defs: DefectDef[],
  costOf: (code: string) => number
): { applied: string[]; suppressed: { code: string; reason: string }[] } {
  const byCode = new Map(defs.map((d) => [d.code, d]));
  const unique = [...new Set(selected)];
  const suppressed: { code: string; reason: string }[] = [];
  const known = unique.filter((c) => {
    if (!byCode.has(c)) {
      suppressed.push({ code: c, reason: "Unknown defect code" });
      return false;
    }
    return true;
  });

  const winners = new Map<string, string>(); // group -> code
  const ungrouped: string[] = [];
  for (const code of known) {
    const g = byCode.get(code)!.exclusiveGroup;
    if (!g) {
      ungrouped.push(code);
      continue;
    }
    const current = winners.get(g);
    if (!current) winners.set(g, code);
    else if (costOf(code) > costOf(current)) {
      suppressed.push({ code: current, reason: `Covered by the ${g} repair` });
      winners.set(g, code);
    } else suppressed.push({ code, reason: `Covered by the ${g} repair` });
  }
  const presentGroups = new Set(winners.keys());
  const applied = [...ungrouped, ...winners.values()].filter((code) => {
    const sup = byCode.get(code)!.supersededBy.find((g) => presentGroups.has(g));
    if (sup) {
      suppressed.push({ code, reason: `Moot once the ${sup} repair is done` });
      return false;
    }
    return true;
  });
  return { applied, suppressed };
}

export function calculateQuote(input: QuoteInput, ctx: PricingContext): PricingResult {
  const p = ctx.params;
  const lines: BreakdownLine[] = [];
  const warnings: string[] = [];
  const v = ctx.ruleSetVersion;
  const stop = (
    status: "NO_OFFER" | "MANUAL_REVIEW",
    code: Extract<PricingResult, { status: "NO_OFFER" | "MANUAL_REVIEW" }>["code"],
    reason: string
  ): PricingResult => ({ status, code, reason, ruleSetVersion: v, lines, warnings });

  if (!ctx.model.quotingEnabled) return stop("MANUAL_REVIEW", "MODEL_DISABLED", "Automated quotes are not enabled for this model yet.");
  if (input.financing === "RESTRICTED")
    return stop("NO_OFFER", "RESTRICTED_DEVICE", "We can't buy devices that are reported lost, stolen, or carrier-blocked.");

  const storage = ctx.storages.find((s) => s.gb === input.storageGb);
  if (!storage) return stop("NO_OFFER", "INVALID_CONFIGURATION", "That storage size doesn't exist for this model.");

  const blocking = input.defects
    .map((c) => ctx.defects.find((d) => d.code === c))
    .filter((d): d is DefectDef => !!d && d.blocksAutoQuote);
  if (blocking.length)
    return stop("MANUAL_REVIEW", "NEEDS_HUMAN_DIAGNOSIS", `A person needs to look at this one (${blocking.map((d) => d.name).join(", ")}).`);

  // ---- 1. expected resale proceeds
  const usable = ctx.resaleBases.filter((b) => b.approved || !ctx.requireApprovedBasis);
  const exact = usable.find((b) => b.storageGb === input.storageGb);
  const modelLevel = usable.find((b) => b.storageGb === null);
  let resale: number;
  if (exact) {
    resale = exact.amountCents;
    lines.push({ code: "RESALE_BASIS", label: "Market resale value", cents: resale, detail: exact.sourceLabel });
  } else if (modelLevel) {
    const tiers = [...ctx.storages].sort((a, b) => a.gb - b.gb);
    const base = tiers[0];
    resale = modelLevel.amountCents;
    lines.push({ code: "RESALE_BASIS", label: "Market resale value", cents: resale, detail: modelLevel.sourceLabel });
    if (storage.gb !== base.gb) {
      if (storage.launchMsrpCents === null || base.launchMsrpCents === null)
        return stop("MANUAL_REVIEW", "INSUFFICIENT_DATA", "We don't have verified pricing for this storage size yet.");
      const step = Math.round((storage.launchMsrpCents - base.launchMsrpCents) * p.storageValueRetention);
      resale += step;
      lines.push({ code: "STORAGE", label: `${input.storageGb >= 1024 ? input.storageGb / 1024 + "TB" : input.storageGb + "GB"} storage`, cents: step });
    }
  } else {
    return stop("MANUAL_REVIEW", "INSUFFICIENT_DATA", "We don't have enough verified market data to price this model automatically yet.");
  }

  const mult = p.conditionMultipliers[input.condition];
  const condAdj = Math.round(resale * mult) - resale;
  resale += condAdj;
  if (condAdj !== 0) lines.push({ code: "CONDITION", label: `Cosmetic condition: ${input.condition.toLowerCase()}`, cents: condAdj });

  if (ctx.colorAdjustment) {
    const c = ctx.colorAdjustment.type === "FIXED" ? ctx.colorAdjustment.amount : Math.round(resale * ctx.colorAdjustment.amount);
    if (c !== 0) {
      resale += c;
      lines.push({ code: "COLOR", label: `Color: ${input.colorName}`, cents: c });
    }
  }
  const expectedResale = resale;

  // ---- 2. repairs (deduplicated)
  const costOf = (code: string) => {
    const rule = pickRepairRule(ctx.repairRules, code, input.modelId);
    return rule ? applyAdjustment(rule, expectedResale) : 0;
  };
  const { applied, suppressed } = resolveDefects(input.defects, ctx.defects, costOf);
  for (const code of applied) {
    const rule = pickRepairRule(ctx.repairRules, code, input.modelId);
    const def = ctx.defects.find((d) => d.code === code)!;
    if (!rule) return stop("MANUAL_REVIEW", "INSUFFICIENT_DATA", `We haven't priced the repair for "${def.name}" yet.`);
    lines.push({
      code: `REPAIR:${code}`,
      label: `Repair: ${def.name}`,
      cents: -costOf(code),
      detail: rule.validated ? "Validated repair cost" : "Estimated repair cost",
    });
  }

  // ---- 3. battery + carrier lock
  const bat = applyAdjustment(p.batteryDeductions[input.battery], expectedResale);
  if (bat) lines.push({ code: "BATTERY", label: "Battery service", cents: -bat });
  const lock = applyAdjustment(p.carrierLock[input.lockStatus], expectedResale);
  if (lock) lines.push({ code: "CARRIER_LOCK", label: input.lockStatus === "LOCKED" ? "Carrier-locked" : "Lock status unconfirmed", cents: -lock });

  // ---- 4. cost of doing business
  const fees = Math.round(expectedResale * p.resaleFeePct);
  const returns = Math.round(expectedResale * p.returnsReservePct);
  const risk = Math.round(expectedResale * p.riskReservePct);
  const margin = Math.max(Math.round(expectedResale * p.targetMarginPct), p.minProfitCents);
  lines.push({ code: "RESALE_FEES", label: "Resale fees", cents: -fees });
  lines.push({ code: "SHIPPING", label: "Shipping and handling", cents: -p.shippingHandlingCents });
  lines.push({ code: "RETURNS_RESERVE", label: "Warranty and returns reserve", cents: -returns });
  lines.push({ code: "RISK_RESERVE", label: "Risk reserve", cents: -risk });
  lines.push({ code: "MARGIN", label: "Our margin", cents: -margin });

  const raw = lines.reduce((sum, l) => sum + l.cents, 0);
  const standard = floorDollars(raw);
  if (standard < p.minOfferCents)
    return stop("NO_OFFER", "BELOW_MINIMUM", "After repairs, this phone is worth less than we can responsibly pay for it. We can still recycle it for free.");

  if (input.financing === "FINANCED") warnings.push("The phone must be fully paid off before we can complete the purchase.");
  if (input.financing === "UNKNOWN") warnings.push("We'll confirm the phone is paid off before payout.");
  if (input.lockStatus === "UNKNOWN") warnings.push("We'll confirm carrier-lock status at inspection.");
  if (applied.some((c) => !pickRepairRule(ctx.repairRules, c, input.modelId)?.validated))
    warnings.push("Includes estimated repair costs that are confirmed at inspection.");

  // ---- 5. same-day fulfillment (applied after the standard offer)
  let dropoff: number | null = null;
  let courier: number | null = null;
  let dPct: number | null = null;
  let cPct: number | null = null;
  if (input.sameDayEligible) {
    const clamp = (f: { pct: number; minPct: number; maxPct: number }) => Math.min(f.maxPct, Math.max(f.minPct, f.pct));
    dPct = clamp(p.fulfillment.DROPOFF);
    cPct = clamp(p.fulfillment.COURIER);
    dropoff = floorDollars(Math.round(standard * (1 - dPct)));
    courier = floorDollars(Math.round(standard * (1 - cPct)));
    if (courier > dropoff) {
      courier = dropoff;
      warnings.push("Courier reduction configured below drop-off; courier capped at drop-off price.");
    }
  }

  return {
    status: "OK",
    ruleSetVersion: v,
    expectedResaleCents: expectedResale,
    standardOfferCents: standard,
    dropoffOfferCents: dropoff,
    courierOfferCents: courier,
    dropoffPct: dPct,
    courierPct: cPct,
    lines,
    appliedDefects: applied,
    suppressedDefects: suppressed,
    warnings,
  };
}

export function quoteExpiresAt(createdAt: Date, validDays: number): Date {
  return new Date(createdAt.getTime() + validDays * 86_400_000);
}

export function isQuoteExpired(expiresAt: Date, now: Date = new Date()): boolean {
  return now.getTime() >= expiresAt.getTime();
}
