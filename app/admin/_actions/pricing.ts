"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { actorOf, audit, requireAdmin } from "@/lib/auth";
import { db, transaction } from "@/lib/db";
import { invalidateCatalog } from "@/lib/data";
import { paramsFromForm } from "@/lib/admin/params";
import type { RuleSetParams } from "@/lib/pricing/types";

function back(path: string, kind: "ok" | "err", msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
}
const formObj = (f: FormData) => Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;

/** Copy the published rule set (params + repair rules + modifiers) into a new draft version. */
export async function startDraft() {
  const v = await requireAdmin();
  const created = await transaction(async (tx) => {
    const [existing] = await tx<{ id: string }[]>`select id from app.pricing_rule_sets where status = 'DRAFT' limit 1`;
    if (existing) return false;
    const [pub] = await tx<{ id: string; params: RuleSetParams }[]>`select id, params from app.pricing_rule_sets where status = 'PUBLISHED'`;
    if (!pub) return false;
    const [d] = await tx<{ id: string; version: number }[]>`
      insert into app.pricing_rule_sets (version, status, params, notes)
      select coalesce(max(version), 0) + 1, 'DRAFT', ${tx.json(pub.params as never)}, 'Draft created in admin' from app.pricing_rule_sets
      returning id, version`;
    await tx`insert into app.repair_cost_rules (rule_set_id, defect_code, model_id, adjustment_type, amount, min_cents, max_cents, validated, source, effective_from, effective_to)
      select ${d.id}, defect_code, model_id, adjustment_type, amount, min_cents, max_cents, validated, source, effective_from, effective_to
      from app.repair_cost_rules where rule_set_id = ${pub.id}`;
    await tx`insert into app.pricing_modifiers (rule_set_id, kind, key, model_id, sku_id, adjustment_type, amount, min_cents, max_cents, effective_from, effective_to)
      select ${d.id}, kind, key, model_id, sku_id, adjustment_type, amount, min_cents, max_cents, effective_from, effective_to
      from app.pricing_modifiers where rule_set_id = ${pub.id}`;
    await audit(tx, actorOf(v), "RULE_SET_DRAFT_CREATED", "pricing_rule_sets", d.id, null, { version: d.version, from: pub.id });
    return true;
  });
  back("/admin/pricing", created ? "ok" : "err", created ? "Draft created. Change anything below, check the preview, then publish." : "A draft already exists.");
}

export async function saveDraftParams(form: FormData) {
  const v = await requireAdmin();
  const [d] = await db()<{ id: string; params: RuleSetParams }[]>`select id, params from app.pricing_rule_sets where status = 'DRAFT' limit 1`;
  if (!d) back("/admin/pricing", "err", "Start a draft first.");
  const r = paramsFromForm(d.params, formObj(form));
  if ("error" in r) back("/admin/pricing", "err", r.error);
  else {
    await transaction(async (tx) => {
      await tx`update app.pricing_rule_sets set params = ${tx.json(r.params as never)} where id = ${d.id} and status = 'DRAFT'`;
      await audit(tx, actorOf(v), "RULE_SET_DRAFT_UPDATED", "pricing_rule_sets", d.id, d.params, r.params);
    });
  }
  back("/admin/pricing", "ok", "Draft saved. Nothing changes for customers until you publish.");
}

export async function saveRepairRule(form: FormData) {
  const v = await requireAdmin();
  const f = formObj(form);
  const type = f.type === "PERCENT" ? "PERCENT" : "FIXED";
  const amt = Number(f.amount);
  const min = f.min?.trim() ? Math.round(Number(f.min) * 100) : null;
  const max = f.max?.trim() ? Math.round(Number(f.max) * 100) : null;
  if (!Number.isFinite(amt) || amt < 0 || (type === "PERCENT" && amt > 90)) back("/admin/pricing#repairs", "err", "Repair amount must be 0 or more (percent ≤ 90).");
  if ((min !== null && !Number.isFinite(min)) || (max !== null && !Number.isFinite(max)) || (min !== null && max !== null && min > max))
    back("/admin/pricing#repairs", "err", "Min must be ≤ max, both in dollars.");
  const amount = type === "PERCENT" ? amt / 100 : Math.round(amt * 100);
  await transaction(async (tx) => {
    const [before] = await tx`select r.* from app.repair_cost_rules r join app.pricing_rule_sets s on s.id = r.rule_set_id
      where r.id = ${f.id} and s.status = 'DRAFT'`;
    if (!before) throw new Error("Rule not in the draft");
    const [after] = await tx`update app.repair_cost_rules set adjustment_type = ${type}, amount = ${amount}, min_cents = ${min}, max_cents = ${max},
      validated = ${f.validated === "on"}, source = 'ADMIN' where id = ${f.id} returning *`;
    await audit(tx, actorOf(v), "REPAIR_RULE_UPDATED", "repair_cost_rules", f.id, before, after);
  });
  back("/admin/pricing", "ok", "Repair cost saved to the draft.");
}

export async function publishDraft() {
  const v = await requireAdmin();
  const version = await transaction(async (tx) => {
    const [d] = await tx<{ id: string; version: number }[]>`select id, version from app.pricing_rule_sets where status = 'DRAFT' limit 1 for update`;
    if (!d) return null;
    const [old] = await tx<{ id: string }[]>`update app.pricing_rule_sets set status = 'RETIRED' where status = 'PUBLISHED' returning id`;
    await tx`update app.pricing_rule_sets set status = 'PUBLISHED', published_at = now(), published_by = ${v.userId} where id = ${d.id}`;
    await audit(tx, actorOf(v), "RULE_SET_PUBLISHED", "pricing_rule_sets", d.id, { retired: old?.id ?? null }, { version: d.version });
    return d.version;
  });
  revalidatePath("/admin", "layout");
  back("/admin/pricing", version ? "ok" : "err", version ? `Version ${version} is live. New quotes use it; existing quotes keep the price they were given.` : "No draft to publish.");
}

export async function discardDraft() {
  const v = await requireAdmin();
  await transaction(async (tx) => {
    const [d] = await tx<{ id: string }[]>`select id from app.pricing_rule_sets where status = 'DRAFT' limit 1`;
    if (!d) return;
    await tx`delete from app.repair_cost_rules where rule_set_id = ${d.id}`;
    await tx`delete from app.pricing_modifiers where rule_set_id = ${d.id}`;
    await tx`delete from app.pricing_rule_sets where id = ${d.id} and status = 'DRAFT'`;
    await audit(tx, actorOf(v), "RULE_SET_DRAFT_DISCARDED", "pricing_rule_sets", d.id);
  });
  back("/admin/pricing", "ok", "Draft discarded.");
}

/** Market values that are flagged (anomalous tier, or a model-level guess) never get bulk-approved. */
export async function approveAllUnflagged() {
  const v = await requireAdmin();
  const n = await transaction(async (tx) => {
    const rows = await tx<{ id: string }[]>`
      update app.resale_basis b set status = 'APPROVED', approved_by = ${v.userId}, approved_at = now()
      where b.status = 'PENDING_REVIEW' and b.storage_id is not null
        and not exists (select 1 from app.price_observations o where o.id = b.derived_from and o.notes ilike '%ANOMALY%')
      returning b.id`;
    await audit(tx, actorOf(v), "RESALE_BASIS_BULK_APPROVED", "resale_basis", null, null, { count: rows.length });
    return rows.length;
  });
  invalidateCatalog();
  revalidatePath("/admin", "layout");
  back("/admin/pricing/spot-check", "ok", `Published ${n} market values. Those phones now get instant offers. Flagged ones are still waiting for you below.`);
}

/**
 * Set one market value by hand (and optionally approve or hide it). A changed number is locked: the
 * daily market check never replaces it. Unlock it in Market values to hand it back.
 */
export async function saveBasis(form: FormData) {
  const v = await requireAdmin();
  const f = formObj(form);
  const ret = f.return?.startsWith("/admin/") ? f.return : "/admin/pricing/spot-check?review=all";
  const cents = Math.round(Number((f.amountUsd ?? "").replace(/[$,]/g, "")) * 100);
  const status = f.intent === "hide" ? "PENDING_REVIEW" : "APPROVED";
  if (!Number.isFinite(cents) || cents < 100) back(ret, "err", "Market value must be at least $1.");
  await transaction(async (tx) => {
    const [before] = await tx<{ id: string; amount_cents: number; status: string; storage_id: string | null; origin: string; locked: boolean }[]>`
      select id, amount_cents, status, storage_id, origin, locked from app.resale_basis where id = ${f.id} and status <> 'RETIRED'`;
    if (!before) throw new Error("Unknown market value");
    const changed = before.amount_cents !== cents;
    // Approving a value as it stands doesn't make it "yours"; changing the number does.
    const manual = changed || before.locked;
    const [after] = await tx`update app.resale_basis set amount_cents = ${cents}, status = ${status},
      approved_by = ${status === "APPROVED" ? v.userId : null}, approved_at = ${status === "APPROVED" ? new Date() : null},
      origin = ${manual ? "MANUAL" : before.origin}, locked = ${manual}, source_id = case when ${manual} then null else source_id end,
      changed_at = case when ${changed} then now() else changed_at end
      where id = ${f.id} returning id, amount_cents, status, origin, locked`;
    if (manual && before.storage_id)
      await tx`update app.market_proposals set status = 'SUPERSEDED', decided_at = now() where storage_id = ${before.storage_id} and status = 'PENDING'`;
    await audit(tx, actorOf(v), status === "APPROVED" ? "RESALE_BASIS_APPROVED" : "RESALE_BASIS_HIDDEN", "resale_basis", f.id, before, after);
  });
  invalidateCatalog();
  revalidatePath("/admin", "layout");
  back(ret, "ok", status === "APPROVED" ? "Saved and live." : "Hidden — customers won't see that storage size until you approve it again.");
}
