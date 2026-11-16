import "server-only";
import { db } from "./db";
import { marketLabel, type MarketOrigin } from "./market-label";
import type { Territory } from "./territory";
import type { Adjustment, DefectDef, PricingContext, RepairRule, ResaleBasis, RuleSetParams } from "./pricing/types";

export interface CatalogModel {
  slug: string;
  /** "apple" or "samsung" (optional so older callers that build these by hand still type-check) */
  manufacturer?: string;
  name: string;
  generation: string;
  quotingEnabled: boolean;
  storage: number[];
  colors: string[];
  /** "phone" or "tablet" (optional for the same reason as manufacturer; missing means phone) */
  category?: string;
  /** tablets only: what the customer picks first; the Wi-Fi and cellular versions of a tablet share it */
  family?: string;
  /** tablets only: a Wi-Fi model skips the carrier questions */
  connectivity?: "WIFI" | "CELLULAR";
}

/**
 * The public phone list barely changes, but every wizard and search visit asks for it.
 * Keeping one copy in memory for a minute turns most of those into zero database round trips.
 * Admin actions that change it call invalidateCatalog(), so Brandon still sees his edits immediately.
 */
const CATALOG_TTL_MS = 60_000;
const g = globalThis as unknown as { __sbCatalog?: { at: number; data: Promise<CatalogModel[]> } };
export function invalidateCatalog() {
  g.__sbCatalog = undefined;
}
export async function loadCatalog(): Promise<CatalogModel[]> {
  const hit = g.__sbCatalog;
  if (hit && Date.now() - hit.at < CATALOG_TTL_MS) return hit.data;
  const data = loadCatalogFresh();
  g.__sbCatalog = { at: Date.now(), data };
  data.catch(() => invalidateCatalog()); // never cache a failure
  return data;
}

/**
 * Public catalog for the wizard and search: only models we can actually price, and only
 * the storage tiers that have a usable market value. Anything unpriced stays invisible.
 */
async function loadCatalogFresh(): Promise<CatalogModel[]> {
  const sql = db();
  const requireApproved = await getSetting<boolean>("require_approved_resale_basis", true);
  const statuses = requireApproved ? ["APPROVED"] : ["APPROVED", "PENDING_REVIEW"];
  const rows = await sql<{ slug: string; manufacturer: string; name: string; generation: string; quoting_enabled: boolean; storage: number[] | null; colors: string[] | null;
    category: string; family: string | null; connectivity: string | null }[]>`
    select m.slug, mf.slug manufacturer, m.name, m.generation, m.quoting_enabled, m.category_slug category,
      m.external_refs->>'family' family, m.external_refs->>'connectivity' connectivity,
      (select array_agg(s.capacity_gb order by s.capacity_gb) from app.model_storage s
        where s.model_id = m.id and exists (
          select 1 from app.resale_basis b where b.model_id = m.id and (b.storage_id = s.id or b.storage_id is null)
            and b.status = any(${statuses}))) storage,
      (select array_agg(name order by sort) from app.model_colors where model_id = m.id) colors
    from app.device_models m
    join app.manufacturers mf on mf.id = m.manufacturer_id
    where m.quoting_enabled
    order by m.release_date desc nulls first, m.name desc`;
  return rows
    .map((r) => ({
      slug: r.slug,
      manufacturer: r.manufacturer,
      name: r.name,
      generation: r.generation,
      quotingEnabled: r.quoting_enabled,
      storage: r.storage ?? [],
      colors: r.colors ?? [],
      category: r.category,
      ...(r.category === "tablet"
        ? { family: r.family ?? r.name, connectivity: r.connectivity === "CELLULAR" ? ("CELLULAR" as const) : ("WIFI" as const) }
        : {}),
    }))
    .filter((m) => m.storage.length > 0 && m.colors.length > 0);
}

export async function loadTerritories(): Promise<Territory[]> {
  const rows = await db()<{ id: string; name: string; enabled: boolean; booking_open: boolean; zips: { zip: string; city: string }[] }[]>`
    select t.id, t.name, t.enabled, t.booking_open,
      coalesce((select json_agg(json_build_object('zip', z.zip, 'city', z.city)) from app.territory_zips z where z.territory_id = t.id), '[]') zips
    from app.territories t`;
  return rows.map((r) => ({ id: r.id, name: r.name, enabled: r.enabled, bookingOpen: r.booking_open, zips: r.zips }));
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const [row] = await db()<{ value: T }[]>`select value from app.settings where key = ${key}`;
  return row ? row.value : fallback;
}

export interface ResolvedDevice {
  modelId: string;
  modelName: string;
  skuId: string | null;
  skuCode: string | null;
}

export async function resolveDevice(modelSlug: string, storageGb: number, color: string): Promise<ResolvedDevice | null> {
  const [m] = await db()<{ id: string; name: string }[]>`select id, name from app.device_models where slug = ${modelSlug}`;
  if (!m) return null;
  const [sku] = await db()<{ id: string; code: string }[]>`
    select k.id, k.code from app.skus k
    join app.model_storage s on s.id = k.storage_id
    join app.model_colors c on c.id = k.color_id
    where k.model_id = ${m.id} and s.capacity_gb = ${storageGb} and c.name = ${color} and k.enabled`;
  return { modelId: m.id, modelName: m.name, skuId: sku?.id ?? null, skuCode: sku?.code ?? null };
}

/** Everything the pricing engine needs for one model, read fresh from the database. */
export async function loadPricingContext(
  modelId: string,
  colorName: string,
  opts: { ruleSetId?: string; treatPendingAsApproved?: boolean } = {}
): Promise<{ ctx: PricingContext; ruleSetId: string } | null> {
  const sql = db();
  const [rs] = opts.ruleSetId
    ? await sql<{ id: string; version: number; params: RuleSetParams }[]>`select id, version, params from app.pricing_rule_sets where id = ${opts.ruleSetId}`
    : await sql<{ id: string; version: number; params: RuleSetParams }[]>`select id, version, params from app.pricing_rule_sets where status = 'PUBLISHED'`;
  if (!rs) return null;

  const [model] = await sql<{ id: string; name: string; quoting_enabled: boolean }[]>`
    select id, name, quoting_enabled from app.device_models where id = ${modelId}`;

  const defects = await sql<{ code: string; name: string; region: DefectDef["region"]; kind: DefectDef["kind"]; exclusive_group: string | null; superseded_by: string[]; blocks_auto_quote: boolean }[]>`
    select code, name, region, kind, exclusive_group, superseded_by, blocks_auto_quote from app.defect_types order by sort`;

  const repair = await sql<{ id: string; defect_code: string; model_id: string | null; adjustment_type: "FIXED" | "PERCENT"; amount: string; min_cents: number | null; max_cents: number | null; validated: boolean }[]>`
    select id, defect_code, model_id, adjustment_type, amount, min_cents, max_cents, validated
    from app.repair_cost_rules
    where rule_set_id = ${rs.id}
      -- The all-model repair costs were worked out for phones. Anything else gets only repair costs set for that
      -- exact model, so a damaged tablet goes to a person until its repairs are priced.
      and (model_id = ${modelId} or (model_id is null and (select category_slug from app.device_models where id = ${modelId}) = 'phone'))
      and effective_from <= now() and (effective_to is null or effective_to > now())`;

  const storages = await sql<{ gb: number; msrp: number | null }[]>`
    select s.capacity_gb gb, o.amount_cents msrp from app.model_storage s
    left join lateral (
      select amount_cents from app.price_observations
      where storage_id = s.id and price_type = 'LAUNCH_MSRP' order by observed_at desc limit 1
    ) o on true
    where s.model_id = ${modelId}`;

  // The label customers see says "Market data" (or "Market estimate") and the day the value last changed.
  const bases = await sql<{ id: string; amount_cents: number; gb: number | null; status: string; origin: MarketOrigin; changed_at: Date }[]>`
    select b.id, b.amount_cents, s.capacity_gb gb, b.status, b.origin, b.changed_at
    from app.resale_basis b
    left join app.model_storage s on s.id = b.storage_id
    where b.model_id = ${modelId} and b.status <> 'RETIRED'`;

  const [color] = await sql<{ adjustment_type: "FIXED" | "PERCENT"; amount: string; min_cents: number | null; max_cents: number | null }[]>`
    select adjustment_type, amount, min_cents, max_cents from app.pricing_modifiers
    where rule_set_id = ${rs.id} and kind = 'COLOR' and key = ${colorName}
      and (model_id is null or model_id = ${modelId}) and sku_id is null
      and effective_from <= now() and (effective_to is null or effective_to > now())
    order by model_id nulls last limit 1`;

  const requireApproved = await getSetting<boolean>("require_approved_resale_basis", true);

  const ctx: PricingContext = {
    ruleSetVersion: rs.version,
    params: rs.params,
    defects: defects.map((d) => ({
      code: d.code, name: d.name, region: d.region, kind: d.kind,
      exclusiveGroup: d.exclusive_group, supersededBy: d.superseded_by, blocksAutoQuote: d.blocks_auto_quote,
    })),
    repairRules: repair.map<RepairRule>((r) => ({
      id: r.id, defectCode: r.defect_code, modelId: r.model_id, type: r.adjustment_type, amount: Number(r.amount),
      minCents: r.min_cents ?? undefined, maxCents: r.max_cents ?? undefined, validated: r.validated,
    })),
    model: { id: model.id, name: model.name, quotingEnabled: model.quoting_enabled },
    storages: storages.map((s) => ({ gb: s.gb, launchMsrpCents: s.msrp })),
    resaleBases: bases.map<ResaleBasis>((b) => ({
      id: b.id, amountCents: b.amount_cents, storageGb: b.gb, approved: b.status === "APPROVED" || (!!opts.treatPendingAsApproved && b.status === "PENDING_REVIEW"),
      sourceLabel: marketLabel(b.origin, b.changed_at),
    })),
    colorAdjustment: color
      ? ({ type: color.adjustment_type, amount: Number(color.amount), minCents: color.min_cents ?? undefined, maxCents: color.max_cents ?? undefined } satisfies Adjustment)
      : null,
    requireApprovedBasis: requireApproved,
  };
  return { ctx, ruleSetId: rs.id };
}
