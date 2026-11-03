export type Condition = "EXCELLENT" | "GREAT" | "GOOD" | "FAIR";
export type BatteryBucket = "BELOW_85" | "85_89" | "90_93" | "94_95" | "96_99" | "100" | "UNKNOWN";
export type LockStatus = "UNLOCKED" | "LOCKED" | "UNKNOWN";
export type Financing = "PAID_OFF" | "FINANCED" | "UNKNOWN" | "RESTRICTED";
export type FulfillmentMethod = "MAIL_IN" | "DROPOFF" | "COURIER";
export type CarrierCode = "UNLOCKED" | "ATT" | "VERIZON" | "TMOBILE" | "USCELLULAR" | "OTHER" | "UNKNOWN";

export const CONDITIONS: Condition[] = ["EXCELLENT", "GREAT", "GOOD", "FAIR"];
export const BATTERY_BUCKETS: BatteryBucket[] = ["BELOW_85", "85_89", "90_93", "94_95", "96_99", "100", "UNKNOWN"];

export interface Adjustment {
  type: "FIXED" | "PERCENT";
  /** FIXED: cents. PERCENT: fraction of expected resale (0.1 = 10%). */
  amount: number;
  minCents?: number;
  maxCents?: number;
}

export interface DefectDef {
  code: string;
  name: string;
  region: "FRONT" | "BACK" | "SIDES" | "TOP" | "BOTTOM" | "CAMERAS" | "INTERNAL";
  kind: "COSMETIC" | "FUNCTIONAL";
  /** Defects in the same group are fixed by one repair: only the costliest counts. */
  exclusiveGroup: string | null;
  /** If any defect from these groups is present, this defect adds no deduction. */
  supersededBy: string[];
  /** true = an automated price would be a guess; route to a human. */
  blocksAutoQuote: boolean;
}

export interface RepairRuleSeed extends Adjustment {
  defectCode: string;
}

export interface RepairRule extends RepairRuleSeed {
  id?: string;
  /** null = default for every model */
  modelId: string | null;
  validated: boolean;
}

export interface RuleSetParams {
  conditionMultipliers: Record<Condition, number>;
  batteryDeductions: Record<BatteryBucket, Adjustment>;
  carrierLock: Record<LockStatus, Adjustment>;
  /** share of the launch-MSRP gap between storage tiers that survives into resale value */
  storageValueRetention: number;
  resaleFeePct: number;
  shippingHandlingCents: number;
  returnsReservePct: number;
  riskReservePct: number;
  targetMarginPct: number;
  minProfitCents: number;
  /** below this the standard offer is not worth making; route to recycling/manual */
  minOfferCents: number;
  fulfillment: Record<"DROPOFF" | "COURIER", { pct: number; minPct: number; maxPct: number }>;
  quoteValidDays: number;
  /**
   * COST_PLUS (v1): resale − fees − shipping − reserves − margin, then same-day % off the standard offer.
   * MARKET_PERCENT (v2): each method is a fixed % below market value, then repairs/battery/lock come off.
   */
  pricingModel?: "COST_PLUS" | "MARKET_PERCENT";
  /** fraction BELOW market value for each method, e.g. { standard: 0.2, dropoff: 0.33, courier: 0.38 } */
  marketPercent?: { standard: number; dropoff: number; courier: number };
}

export interface ResaleBasis {
  id?: string;
  amountCents: number;
  /** null = model-level basis; applies to the base storage tier */
  storageGb: number | null;
  approved: boolean;
  sourceLabel: string;
}

export interface PricingContext {
  ruleSetVersion: number;
  params: RuleSetParams;
  defects: DefectDef[];
  repairRules: RepairRule[];
  model: { id: string; name: string; quotingEnabled: boolean };
  storages: { gb: number; launchMsrpCents: number | null }[];
  resaleBases: ResaleBasis[];
  colorAdjustment?: Adjustment | null;
  requireApprovedBasis: boolean;
}

export interface QuoteInput {
  modelId: string;
  storageGb: number;
  colorName: string;
  originalCarrier: CarrierCode;
  lockStatus: LockStatus;
  financing: Financing;
  battery: BatteryBucket;
  condition: Condition;
  defects: string[];
  sameDayEligible: boolean;
}

export interface BreakdownLine {
  code: string;
  label: string;
  /** signed cents: positive adds value, negative deducts */
  cents: number;
  detail?: string;
}

export type PricingResult =
  | {
      status: "OK";
      ruleSetVersion: number;
      expectedResaleCents: number;
      standardOfferCents: number;
      dropoffOfferCents: number | null;
      courierOfferCents: number | null;
      dropoffPct: number | null;
      courierPct: number | null;
      lines: BreakdownLine[];
      appliedDefects: string[];
      suppressedDefects: { code: string; reason: string }[];
      warnings: string[];
    }
  | {
      status: "NO_OFFER" | "MANUAL_REVIEW";
      ruleSetVersion: number;
      reason: string;
      code:
        | "RESTRICTED_DEVICE"
        | "NEEDS_HUMAN_DIAGNOSIS"
        | "INSUFFICIENT_DATA"
        | "MODEL_DISABLED"
        | "INVALID_CONFIGURATION"
        | "BELOW_MINIMUM";
      lines: BreakdownLine[];
      warnings: string[];
    };
