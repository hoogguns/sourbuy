"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { actorOf, audit, requireAdmin } from "@/lib/auth";
import { db, transaction } from "@/lib/db";
import { newReference } from "@/lib/security";
import { parseUsdToCents } from "@/lib/csv";
import { buildPreview, changedRows, type ImportKind, type ImportLookups, type PreviewRow } from "@/lib/admin/import";
import { imeiHash, isValidImei } from "@/lib/imei";
import { MARKET_SOURCES } from "@/lib/retail/pricing";

function back(path: string, kind: "ok" | "err", msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
}
const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string).trim() : "");
const CONDS = ["EXCELLENT", "GREAT", "GOOD", "FAIR"];
const INV_STATUS = ["INTAKE", "REFURBISHING", "READY", "LISTED", "RESERVED", "SOLD", "RETURNED", "SCRAPPED"];

/* ───────── retail list prices ───────── */

export async function setRetailPrice(form: FormData) {
  const v = await requireAdmin();
  const modelId = str(form, "modelId"), storageId = str(form, "storageId");
  const condition = CONDS.includes(str(form, "condition")) ? str(form, "condition") : null;
  const raw = str(form, "priceUsd");
  const cents = raw === "" ? null : parseUsdToCents(raw);
  const ret = str(form, "return").startsWith("/admin/") ? str(form, "return") : "/admin/retail";
  if (raw !== "" && cents === null) back(ret, "err", `"${raw}" isn't a price.`);
  await transaction(async (tx) => {
    const [cur] = await tx<{ id: string; price_cents: number }[]>`
      select id, price_cents from app.retail_prices where model_id = ${modelId} and storage_id = ${storageId}
        and condition is not distinct from ${condition} for update`;
    if (cents === null) {
      if (!cur) return;
      await tx`insert into app.retail_price_history (retail_price_id, old_cents, new_cents, source, changed_by) values (${cur.id}, ${cur.price_cents}, null, 'MANUAL', ${actorOf(v)})`;
      await tx`delete from app.retail_prices where id = ${cur.id}`;
      return;
    }
    if (cur?.price_cents === cents) return;
    const [row] = cur
      ? await tx<{ id: string }[]>`update app.retail_prices set price_cents = ${cents}, source = 'MANUAL', updated_by = ${actorOf(v)}, updated_at = now() where id = ${cur.id} returning id`
      : await tx<{ id: string }[]>`insert into app.retail_prices (model_id, storage_id, condition, price_cents, source, updated_by)
          values (${modelId}, ${storageId}, ${condition}, ${cents}, 'MANUAL', ${actorOf(v)}) returning id`;
    await tx`insert into app.retail_price_history (retail_price_id, old_cents, new_cents, source, changed_by) values (${row.id}, ${cur?.price_cents ?? null}, ${cents}, 'MANUAL', ${actorOf(v)})`;
  });
  back(ret, "ok", cents === null ? "Price removed — that phone is hidden from the store." : "Price saved.");
}

/**
 * Re-derive list prices from the newest Swappa sale price, rounded to the nearest $X9.
 * Prices that came from market data (including the ones made automatically when a bought phone was stocked)
 * are refreshed; hand-set and spreadsheet prices are only touched with "include hand-set prices".
 */
export async function regenerateRetail(form: FormData) {
  const v = await requireAdmin();
  const overwrite = str(form, "overwrite") === "on";
  const n = await transaction(async (tx) => {
    const latest = await tx<{ model_id: string; storage_id: string; amount_cents: number }[]>`
      select distinct on (o.storage_id) o.model_id, o.storage_id, o.amount_cents
      from app.price_observations o
      where o.price_type = 'USED_RESALE' and o.source_name = 'Swappa' and o.storage_id is not null and coalesce(o.notes, '') not ilike '%ANOMALY%'
      order by o.storage_id, o.observed_at desc`;
    let changed = 0;
    for (const l of latest) {
      const [cur] = await tx<{ id: string; price_cents: number; source: string }[]>`
        select id, price_cents, source from app.retail_prices where model_id = ${l.model_id} and storage_id = ${l.storage_id} and condition is null for update`;
      if (cur && !MARKET_SOURCES.includes(cur.source) && !overwrite) continue;
      const [{ p }] = await tx<{ p: number }[]>`select app.round_to_x9(${l.amount_cents}) p`;
      if (cur?.price_cents === p && cur.source === "SWAPPA_X9") continue;
      const [row] = cur
        ? await tx<{ id: string }[]>`update app.retail_prices set price_cents = ${p}, market_ref_cents = ${l.amount_cents}, source = 'SWAPPA_X9', updated_by = ${actorOf(v)}, updated_at = now() where id = ${cur.id} returning id`
        : await tx<{ id: string }[]>`insert into app.retail_prices (model_id, storage_id, condition, price_cents, market_ref_cents, source, updated_by)
            values (${l.model_id}, ${l.storage_id}, null, ${p}, ${l.amount_cents}, 'SWAPPA_X9', ${actorOf(v)}) returning id`;
      if (cur?.price_cents !== p) {
        await tx`insert into app.retail_price_history (retail_price_id, old_cents, new_cents, source, changed_by) values (${row.id}, ${cur?.price_cents ?? null}, ${p}, 'SWAPPA_X9', ${actorOf(v)})`;
        changed++;
      }
    }
    await audit(tx, actorOf(v), "RETAIL_REGENERATED", "retail_prices", null, null, { changed, overwrite });
    return changed;
  });
  back("/admin/retail", "ok", `${n} list price${n === 1 ? "" : "s"} updated from the latest market data.`);
}

/* ───────── inventory ───────── */

export async function addInventory(form: FormData) {
  const v = await requireAdmin();
  const modelId = str(form, "modelId"), storageId = str(form, "storageId"), colorId = str(form, "colorId") || null;
  const condition = str(form, "condition");
  const battery = str(form, "battery") ? Number(str(form, "battery")) : null;
  const cost = str(form, "costUsd") ? parseUsdToCents(str(form, "costUsd")) : null;
  const imei = str(form, "imei");
  const ret = `/admin/inventory/new?model=${encodeURIComponent(str(form, "modelSlug"))}`;
  if (!CONDS.includes(condition)) back(ret, "err", "Pick a condition.");
  if (battery !== null && (!Number.isInteger(battery) || battery < 0 || battery > 100)) back(ret, "err", "Battery health is 0–100.");
  if (str(form, "costUsd") && cost === null) back(ret, "err", "Cost must be a dollar amount.");
  if (imei && !isValidImei(imei)) back(ret, "err", "That IMEI doesn't look right (15 digits, valid check digit).");
  let ih: { hash: string; last4: string } | null = null;
  if (imei) {
    try { ih = imeiHash(imei); } catch { back(ret, "err", "Set IMEI_HASH_SECRET on the server before recording IMEIs."); }
  }
  const stockRef = newReference("INV");
  const id = await transaction(async (tx) => {
    const [sku] = colorId
      ? await tx<{ id: string }[]>`select id from app.skus where model_id = ${modelId} and storage_id = ${storageId} and color_id = ${colorId}`
      : [];
    const [row] = await tx<{ id: string }[]>`
      insert into app.inventory_items (stock_ref, model_id, storage_id, color_id, sku_id, condition, battery_health, carrier, lock_status,
        imei_last4, imei_hash, status, cost_cents, location, notes)
      values (${stockRef}, ${modelId}, ${storageId}, ${colorId}, ${sku?.id ?? null}, ${condition}, ${battery}, ${str(form, "carrier") || null},
        ${["UNLOCKED", "LOCKED"].includes(str(form, "lock")) ? str(form, "lock") : "UNKNOWN"}, ${ih?.last4 ?? null}, ${ih?.hash ?? null},
        ${INV_STATUS.includes(str(form, "status")) ? str(form, "status") : "INTAKE"}, ${cost}, ${str(form, "location") || null}, ${str(form, "notes") || null})
      returning id`;
    await audit(tx, actorOf(v), "INVENTORY_ADDED", "inventory_items", row.id, null, { stockRef, condition, cost });
    return row.id;
  }).catch((e: unknown) => {
    if (String(e).includes("imei_hash")) back(ret, "err", "That IMEI is already in inventory.");
    throw e;
  });
  back(`/admin/inventory/${id}`, "ok", `Added as ${stockRef}.`);
}

export async function updateInventory(form: FormData) {
  const v = await requireAdmin();
  const id = str(form, "id");
  const ret = `/admin/inventory/${id}`;
  const status = str(form, "status"), condition = str(form, "condition");
  const override = str(form, "overrideUsd"), cost = str(form, "costUsd"), repair = str(form, "repairUsd");
  const battery = str(form, "battery");
  if (!INV_STATUS.includes(status) || !CONDS.includes(condition)) back(ret, "err", "Pick a status and condition.");
  const overrideCents = override ? parseUsdToCents(override) : null;
  const costCents = cost ? parseUsdToCents(cost) : null;
  const repairCents = repair ? parseUsdToCents(repair) : 0;
  if ((override && !overrideCents) || (cost && costCents === null) || (repair && repairCents === null)) back(ret, "err", "Money fields must be dollar amounts.");
  if (battery && !(Number.isInteger(Number(battery)) && Number(battery) >= 0 && Number(battery) <= 100)) back(ret, "err", "Battery health is 0–100.");
  await transaction(async (tx) => {
    const [before] = await tx<{ status: string; price_override_cents: number | null }[]>`select * from app.inventory_items where id = ${id} for update`;
    if (!before) throw new Error("Unknown item");
    if (before.status === "RESERVED" && status === "LISTED") {
      const [live] = await tx`select 1 from app.retail_order_items i join app.retail_orders o on o.id = i.order_id
        where i.inventory_item_id = ${id} and i.live and o.status in ('PENDING_PAYMENT','PAID','FULFILLING')`;
      if (live) back(ret, "err", "This phone is on an open order. Cancel the order first.");
    }
    const [after] = await tx`update app.inventory_items set status = ${status}, condition = ${condition},
      battery_health = ${battery ? Number(battery) : null}, price_override_cents = ${overrideCents}, cost_cents = ${costCents},
      repair_cost_cents = ${repairCents ?? 0}, location = ${str(form, "location") || null}, notes = ${str(form, "notes") || null},
      reserved_until = case when ${status} = 'RESERVED' then reserved_until else null end
      where id = ${id} returning *`;
    if ((before.price_override_cents ?? null) !== overrideCents)
      await tx`insert into app.retail_price_history (inventory_item_id, old_cents, new_cents, source, changed_by) values (${id}, ${before.price_override_cents}, ${overrideCents}, 'MANUAL', ${actorOf(v)})`;
    await audit(tx, actorOf(v), "INVENTORY_UPDATED", "inventory_items", id, before, after);
  });
  back(ret, "ok", "Saved.");
}

/* ───────── spreadsheet imports ───────── */

async function lookups(kind: ImportKind): Promise<ImportLookups> {
  const sql = db();
  const models = new Map<string, { id: string; name: string; storages: Map<number, string> }>();
  for (const r of await sql<{ id: string; slug: string; name: string; storage_id: string; gb: number }[]>`
    select m.id, m.slug, m.name, s.id storage_id, s.capacity_gb gb from app.device_models m join app.model_storage s on s.model_id = m.id`) {
    if (!models.has(r.slug)) models.set(r.slug, { id: r.id, name: r.name, storages: new Map() });
    models.get(r.slug)!.storages.set(r.gb, r.storage_id);
  }
  const current = new Map<string, number>();
  if (kind === "RETAIL_LIST")
    for (const r of await sql<{ model_id: string; storage_id: string; condition: string | null; price_cents: number }[]>`select model_id, storage_id, condition, price_cents from app.retail_prices`)
      current.set(`${r.model_id}|${r.storage_id}|${r.condition ?? "*"}`, r.price_cents);
  if (kind === "RESALE_BASIS")
    for (const r of await sql<{ model_id: string; storage_id: string; amount_cents: number }[]>`select model_id, storage_id, amount_cents from app.resale_basis where status <> 'RETIRED' and storage_id is not null`)
      current.set(`${r.model_id}|${r.storage_id}`, r.amount_cents);
  const inventory = new Map<string, { id: string; overrideCents: number | null; label: string }>();
  if (kind === "INVENTORY_PRICE")
    for (const r of await sql<{ id: string; stock_ref: string; price_override_cents: number | null; label: string }[]>`
      select i.id, i.stock_ref, i.price_override_cents, m.name || ' ' || s.capacity_gb || 'GB' label
      from app.inventory_items i join app.device_models m on m.id = i.model_id join app.model_storage s on s.id = i.storage_id`)
      inventory.set(r.stock_ref, { id: r.id, overrideCents: r.price_override_cents, label: r.label });
  return { models, current, inventory };
}

export async function uploadImport(form: FormData) {
  const v = await requireAdmin();
  const kind = str(form, "kind") as ImportKind;
  if (!["RETAIL_LIST", "INVENTORY_PRICE", "RESALE_BASIS"].includes(kind)) back("/admin/import", "err", "Pick what the file updates.");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) back("/admin/import", "err", "Choose a CSV file.");
  if (file.size > 1_500_000) back("/admin/import", "err", "Keep the file under 1.5 MB.");
  if (/\.xlsx?$/i.test(file.name)) back("/admin/import", "err", "Save the sheet as CSV first (File → Save As → CSV UTF-8), then upload that.");
  const { rows, error } = buildPreview(kind, await file.text(), await lookups(kind));
  if (error) back("/admin/import", "err", error);
  const [b] = await db()<{ id: string }[]>`
    insert into app.price_import_batches (kind, filename, uploaded_by, rows_total, rows_valid, preview)
    values (${kind}, ${file.name.slice(0, 200)}, ${actorOf(v)}, ${rows.length}, ${rows.filter((r) => !r.error).length}, ${db().json(rows as never)})
    returning id`;
  redirect(`/admin/import/${b.id}`);
}

export async function applyImport(id: string) {
  const v = await requireAdmin();
  const actor = actorOf(v);
  const applied = await transaction(async (tx) => {
    const [b] = await tx<{ id: string; kind: ImportKind; status: string; preview: PreviewRow[] }[]>`
      select id, kind, status, preview from app.price_import_batches where id = ${id} for update`;
    if (!b || b.status !== "PREVIEW") return -1;
    const rows = changedRows(b.preview);
    for (const r of rows) {
      const ref = r.ref ?? {};
      if (b.kind === "INVENTORY_PRICE") {
        await tx`update app.inventory_items set price_override_cents = ${r.newCents} where id = ${ref.id!}`;
        await tx`insert into app.retail_price_history (inventory_item_id, old_cents, new_cents, source, batch_id, changed_by) values (${ref.id!}, ${r.oldCents}, ${r.newCents}, 'CSV', ${b.id}, ${actor})`;
      } else if (b.kind === "RETAIL_LIST") {
        const [cur] = await tx<{ id: string }[]>`select id from app.retail_prices where model_id = ${ref.modelId!} and storage_id = ${ref.storageId!} and condition is not distinct from ${ref.condition ?? null}`;
        if (r.newCents === null) {
          if (cur) {
            await tx`insert into app.retail_price_history (retail_price_id, old_cents, new_cents, source, batch_id, changed_by) values (${cur.id}, ${r.oldCents}, null, 'CSV', ${b.id}, ${actor})`;
            await tx`delete from app.retail_prices where id = ${cur.id}`;
          }
          continue;
        }
        const [row] = cur
          ? await tx<{ id: string }[]>`update app.retail_prices set price_cents = ${r.newCents}, source = 'CSV', updated_by = ${actor}, updated_at = now() where id = ${cur.id} returning id`
          : await tx<{ id: string }[]>`insert into app.retail_prices (model_id, storage_id, condition, price_cents, source, updated_by) values (${ref.modelId!}, ${ref.storageId!}, ${ref.condition ?? null}, ${r.newCents}, 'CSV', ${actor}) returning id`;
        await tx`insert into app.retail_price_history (retail_price_id, old_cents, new_cents, source, batch_id, changed_by) values (${row.id}, ${r.oldCents}, ${r.newCents}, 'CSV', ${b.id}, ${actor})`;
      } else {
        // An uploaded market value is a deliberate admin decision, so it goes live as APPROVED.
        await tx`update app.resale_basis set status = 'RETIRED' where model_id = ${ref.modelId!} and storage_id = ${ref.storageId!} and status <> 'RETIRED'`;
        await tx`insert into app.resale_basis (model_id, storage_id, amount_cents, status, approved_by, approved_at) values (${ref.modelId!}, ${ref.storageId!}, ${r.newCents!}, 'APPROVED', ${v.userId}, now())`;
      }
    }
    await tx`update app.price_import_batches set status = 'APPLIED', applied_at = now() where id = ${b.id}`;
    await audit(tx, actor, "IMPORT_APPLIED", "price_import_batches", b.id, null, { kind: b.kind, changed: rows.length });
    return rows.length;
  });
  if (applied < 0) back(`/admin/import/${id}`, "err", "That upload was already applied or discarded.");
  revalidatePath("/admin", "layout");
  back(`/admin/import/${id}`, "ok", `Applied ${applied} change${applied === 1 ? "" : "s"}.`);
}

export async function discardImport(id: string) {
  await requireAdmin();
  await db()`update app.price_import_batches set status = 'DISCARDED' where id = ${id} and status = 'PREVIEW'`;
  back("/admin/import", "ok", "Upload discarded. Nothing changed.");
}
