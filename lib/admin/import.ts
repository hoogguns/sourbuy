import { csvRecords, parseUsdToCents } from "../csv";

export type ImportKind = "RETAIL_LIST" | "INVENTORY_PRICE" | "RESALE_BASIS";
export const MAX_IMPORT_ROWS = 5000;

export const IMPORT_COLUMNS: Record<ImportKind, string[]> = {
  RETAIL_LIST: ["model_slug", "storage_gb", "condition", "price_usd"],
  INVENTORY_PRICE: ["stock_ref", "price_usd"],
  RESALE_BASIS: ["model_slug", "storage_gb", "market_usd"],
};

export interface PreviewRow {
  line: number;
  key: string;
  label: string;
  oldCents: number | null;
  /** null = clear (hide) the price */
  newCents: number | null;
  error?: string;
  /** ids the apply step needs, resolved now so the preview and the apply agree */
  ref?: Record<string, string | null>;
}

export interface ImportLookups {
  models: Map<string, { id: string; name: string; storages: Map<number, string> }>;
  /** RETAIL_LIST: "modelId|storageId|COND or *" → cents.  RESALE_BASIS: "modelId|storageId" → cents */
  current: Map<string, number>;
  /** INVENTORY_PRICE: stock_ref → { id, overrideCents } */
  inventory: Map<string, { id: string; overrideCents: number | null; label: string }>;
}

const CONDS = new Set(["EXCELLENT", "GREAT", "GOOD", "FAIR"]);
const gb = (n: number) => (n >= 1024 ? `${n / 1024}TB` : `${n}GB`);

/** Validate every row and work out old → new for each, without touching the database. */
export function buildPreview(kind: ImportKind, text: string, lk: ImportLookups): { rows: PreviewRow[]; error?: string } {
  let recs: Record<string, string>[];
  try {
    recs = csvRecords(text);
  } catch {
    return { rows: [], error: "That file couldn't be read as CSV." };
  }
  if (!recs.length) return { rows: [], error: "The file has no data rows." };
  if (recs.length > MAX_IMPORT_ROWS) return { rows: [], error: `Keep it to ${MAX_IMPORT_ROWS} rows per upload.` };
  const missing = IMPORT_COLUMNS[kind].filter((c) => c !== "condition" && !(c in recs[0]));
  if (missing.length) return { rows: [], error: `Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Download the template to see the layout.` };

  const seen = new Set<string>();
  const rows = recs.map((r, i): PreviewRow => {
    const line = i + 2; // header is line 1
    const priceField = kind === "RESALE_BASIS" ? "market_usd" : "price_usd";
    const raw = (r[priceField] ?? "").trim();
    const newCents = raw === "" ? null : parseUsdToCents(raw);
    const bad = (label: string, error: string): PreviewRow => ({ line, key: `bad:${line}`, label, oldCents: null, newCents: null, error });

    if (kind === "INVENTORY_PRICE") {
      const ref = (r.stock_ref ?? "").trim().toUpperCase();
      const item = lk.inventory.get(ref);
      if (!item) return bad(ref || "(blank)", "Unknown stock_ref");
      if (raw !== "" && newCents === null) return bad(item.label, `Price "${raw}" isn't a dollar amount`);
      if (seen.has(ref)) return bad(item.label, "Listed twice in this file");
      seen.add(ref);
      return { line, key: ref, label: `${ref} · ${item.label}`, oldCents: item.overrideCents, newCents, ref: { id: item.id } };
    }

    const slug = (r.model_slug ?? "").trim().toLowerCase();
    const m = lk.models.get(slug);
    const g = Number((r.storage_gb ?? "").replace(/gb$/i, "").trim());
    if (!m) return bad(slug || "(blank)", "Unknown model_slug");
    const storageId = m.storages.get(g);
    if (!storageId) return bad(`${m.name} ${r.storage_gb}`, `${m.name} doesn't come in ${r.storage_gb || "that size"}`);
    if (raw !== "" && newCents === null) return bad(`${m.name} ${gb(g)}`, `Price "${raw}" isn't a dollar amount`);

    if (kind === "RETAIL_LIST") {
      const cond = (r.condition ?? "").trim().toUpperCase();
      if (cond && !CONDS.has(cond)) return bad(`${m.name} ${gb(g)}`, `Condition must be blank, EXCELLENT, GREAT, GOOD or FAIR`);
      const key = `${m.id}|${storageId}|${cond || "*"}`;
      if (seen.has(key)) return bad(`${m.name} ${gb(g)} ${cond}`, "Listed twice in this file");
      seen.add(key);
      return {
        line, key, label: `${m.name} ${gb(g)}${cond ? ` · ${cond.toLowerCase()}` : ""}`,
        oldCents: lk.current.get(key) ?? null, newCents, ref: { modelId: m.id, storageId, condition: cond || null },
      };
    }

    // RESALE_BASIS: blank clears nothing — a market value is required
    if (newCents === null) return bad(`${m.name} ${gb(g)}`, "market_usd is required");
    const key = `${m.id}|${storageId}`;
    if (seen.has(key)) return bad(`${m.name} ${gb(g)}`, "Listed twice in this file");
    seen.add(key);
    return { line, key, label: `${m.name} ${gb(g)}`, oldCents: lk.current.get(key) ?? null, newCents, ref: { modelId: m.id, storageId } };
  });
  return { rows };
}

export const changedRows = (rows: PreviewRow[]) => rows.filter((r) => !r.error && r.oldCents !== r.newCents);
