import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { IMPORT_COLUMNS, type ImportKind } from "@/lib/admin/import";

export const dynamic = "force-dynamic";

/** Current values as CSV. Edit it in Excel/Sheets and upload it back — export doubles as the template. */
export async function GET(req: Request) {
  try {
    await requireAdmin();
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const kind = (new URL(req.url).searchParams.get("kind") ?? "RETAIL_LIST") as ImportKind;
  const sql = db();
  let rows: (string | number)[][] = [];
  if (kind === "RETAIL_LIST") {
    rows = (await sql<{ slug: string; name: string; gb: number; condition: string | null; price: number | null }[]>`
      select m.slug, m.name, s.capacity_gb gb, rp.condition, rp.price_cents price
      from app.device_models m join app.model_storage s on s.model_id = m.id
      left join app.retail_prices rp on rp.model_id = m.id and rp.storage_id = s.id
      order by m.release_date desc nulls first, m.name, s.capacity_gb, rp.condition nulls first`).map((r) => [r.slug, r.gb, r.condition ?? "", r.price === null ? "" : r.price / 100, r.name]);
  } else if (kind === "INVENTORY_PRICE") {
    rows = (await sql<{ stock_ref: string; price: number | null; label: string; status: string }[]>`
      select i.stock_ref, i.price_override_cents price, m.name || ' ' || s.capacity_gb || 'GB ' || i.condition label, i.status
      from app.inventory_items i join app.device_models m on m.id = i.model_id join app.model_storage s on s.id = i.storage_id
      where i.status not in ('SOLD','SCRAPPED') order by i.created_at desc`).map((r) => [r.stock_ref, r.price === null ? "" : r.price / 100, r.label, r.status]);
  } else if (kind === "RESALE_BASIS") {
    rows = (await sql<{ slug: string; name: string; gb: number; amount: number | null; status: string | null }[]>`
      select m.slug, m.name, s.capacity_gb gb, b.amount_cents amount, b.status
      from app.device_models m join app.model_storage s on s.model_id = m.id
      left join app.resale_basis b on b.storage_id = s.id and b.status <> 'RETIRED'
      order by m.release_date desc nulls first, m.name, s.capacity_gb`).map((r) => [r.slug, r.gb, r.amount === null ? "" : r.amount / 100, r.name, r.status ?? "none"]);
  } else return new Response("Unknown kind", { status: 400 });

  // Extra columns to the right (name, status) are for humans; the importer ignores them.
  const extra = kind === "INVENTORY_PRICE" ? ["description", "status"] : kind === "RESALE_BASIS" ? ["model_name", "current_status"] : ["model_name"];
  const csv = "﻿" + toCsv([[...IMPORT_COLUMNS[kind], ...extra], ...rows]);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="sourbuy-${kind.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
