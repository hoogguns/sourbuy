/**
 * Reads prices out of whatever a pasted link returns: a CSV/TSV file, JSON, an HTML page with a
 * table, or a plain page where each line says something like "iPhone 14 Pro 256GB … $387".
 *
 * Output is deliberately dumb: a description, an optional storage size and a price. Working out which
 * phone a row means is match.ts's job, so the two can be tested separately.
 */
export interface RawRow {
  /** everything that describes the phone (model, storage, maybe condition or carrier) */
  text: string;
  storageGb: number | null;
  priceCents: number;
}

export type FeedFormat = "CSV" | "JSON" | "HTML_TABLE" | "TEXT";

export interface ParseResult {
  format: FeedFormat;
  rows: RawRow[];
}

const MIN_CENTS = 10_00;
const MAX_CENTS = 5_000_00;

/** "$1,083.50", "1083", "1 083 USD" → cents. Anything outside $10–$5,000 is not a phone price. */
export function parsePrice(v: unknown): number | null {
  if (typeof v === "number") return inRange(Math.round(v * 100));
  if (typeof v !== "string") return null;
  const m = /(?:^|[^\d.])(\d{1,3}(?:[,\s]\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d])/.exec(` ${v.replace(/ /g, " ")}`);
  if (!m) return null;
  const whole = Number(m[1].replace(/[,\s]/g, ""));
  const frac = m[2] ? Number(m[2].padEnd(2, "0")) : 0;
  return inRange(whole * 100 + frac);
}
const inRange = (c: number) => (Number.isFinite(c) && c >= MIN_CENTS && c <= MAX_CENTS ? c : null);

/** "256GB", "1 TB", "512 gb" → GB. Only sizes phones actually come in. */
export function parseStorage(v: unknown): number | null {
  const s = typeof v === "number" ? `${v}GB` : typeof v === "string" ? v : "";
  const m = /(\d+(?:\.\d+)?)\s*(tb|gb)\b/i.exec(s);
  if (!m) return null;
  const gb = Math.round(Number(m[1]) * (m[2].toLowerCase() === "tb" ? 1024 : 1));
  return [16, 32, 64, 128, 256, 512, 1024, 2048].includes(gb) ? gb : null;
}

// Which column is which, judged by its header.
const MODEL_KEY = /model|device|phone|name|title|product|item|description/i;
const STORAGE_KEY = /storage|capacity|memory|\bgb\b|size/i;
const PRICE_KEYS = [/avg|average|mean|median/i, /sale|sold|resale|market/i, /price|value|amount|usd|\$|cost|offer/i];
const IGNORE_PRICE = /msrp|retail|launch|original|new\b|min|max|low|high|count|qty|quantity|listings/i;

function pickPriceKey(keys: string[]): string | null {
  for (const re of PRICE_KEYS) {
    const k = keys.find((h) => re.test(h) && !IGNORE_PRICE.test(h));
    if (k) return k;
  }
  return null;
}

/** Rows from records that share a set of keys (CSV lines, JSON objects, table rows). */
function rowsFromRecords(records: Record<string, unknown>[]): RawRow[] {
  if (!records.length) return [];
  const keys = [...new Set(records.flatMap((r) => Object.keys(r)))];
  // Wide layout: one column per storage size ("Model | 128GB | 256GB").
  const storageCols = keys.filter((k) => parseStorage(k) !== null && !MODEL_KEY.test(k));
  const modelKeys = keys.filter((k) => MODEL_KEY.test(k) && !storageCols.includes(k));
  const textOf = (r: Record<string, unknown>) => {
    const parts = (modelKeys.length ? modelKeys : keys.filter((k) => typeof r[k] === "string" && parsePrice(r[k]) === null)).map((k) => r[k]);
    return parts.filter((p) => typeof p === "string" || typeof p === "number").join(" ").replace(/\s+/g, " ").trim();
  };
  const out: RawRow[] = [];
  if (storageCols.length >= 2) {
    for (const r of records) {
      const text = textOf(r);
      for (const col of storageCols) {
        const price = parsePrice(r[col]);
        if (text && price !== null) out.push({ text, storageGb: parseStorage(col), priceCents: price });
      }
    }
    return out;
  }
  const priceKey = pickPriceKey(keys);
  if (!priceKey) return [];
  const storageKey = keys.find((k) => STORAGE_KEY.test(k) && k !== priceKey && !MODEL_KEY.test(k)) ?? null;
  for (const r of records) {
    const price = parsePrice(r[priceKey]);
    const text = textOf(r);
    if (price === null || !text) continue;
    out.push({ text, storageGb: (storageKey ? parseStorage(r[storageKey]) : null) ?? parseStorage(text), priceCents: price });
  }
  return out;
}

// ───────────── CSV ─────────────
export function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function parseCsv(body: string): RawRow[] {
  const lines = body.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const head = lines[0];
  const sep = [",", "\t", ";", "|"].map((s) => [s, splitCsvLine(head, s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const headers = splitCsvLine(head, sep).map((h, i) => h || `col${i + 1}`);
  const records = lines.slice(1).map((l) => {
    const cells = splitCsvLine(l, sep);
    return Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ""]));
  });
  return rowsFromRecords(records);
}

// ───────────── JSON ─────────────
function parseJson(data: unknown): RawRow[] {
  const out: RawRow[] = [];
  const walk = (node: unknown, path: string[], depth: number) => {
    if (depth > 8 || node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      const objs = node.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x));
      if (objs.length) {
        // Flatten one level so {"model": "...", "prices": {"avg": 400}} still works.
        const flat = objs.map((o) => {
          const f: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(o)) {
            if (v && typeof v === "object" && !Array.isArray(v)) for (const [k2, v2] of Object.entries(v)) f[`${k} ${k2}`] = v2;
            else f[k] = v;
          }
          return f;
        });
        const rows = rowsFromRecords(flat);
        const prefix = path.filter((p) => !/^\d+$/.test(p) && !/data|items|results|rows|prices|list/i.test(p)).join(" ");
        out.push(...rows.map((r) => ({ ...r, text: `${prefix} ${r.text}`.trim() })));
        if (rows.length) return;
      }
      node.forEach((x, i) => walk(x, [...path, String(i)], depth + 1));
      return;
    }
    const entries = Object.entries(node as Record<string, unknown>);
    // Map layout: {"iPhone 14 Pro": {"128GB": 350, "256GB": 387}}
    const storageEntries = entries.filter(([k, v]) => parseStorage(k) !== null && parsePrice(v) !== null);
    if (storageEntries.length && path.length) {
      for (const [k, v] of storageEntries) out.push({ text: path.join(" "), storageGb: parseStorage(k), priceCents: parsePrice(v)! });
      return;
    }
    for (const [k, v] of entries) {
      // {"iPhone 14 Pro 256GB": 387}
      if ((typeof v === "number" || typeof v === "string") && parseStorage(k) !== null && /[a-z]/i.test(k.replace(/\d+\s*(gb|tb)/i, ""))) {
        const p = parsePrice(v);
        if (p !== null) out.push({ text: k, storageGb: parseStorage(k), priceCents: p });
      } else walk(v, [...path, k], depth + 1);
    }
  };
  walk(data, [], 0);
  return out;
}

// ───────────── HTML ─────────────
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#36": "$", "#x24": "$" };
export function htmlText(s: string): string {
  return s
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      const k = e.toLowerCase();
      if (ENTITIES[k]) return ENTITIES[k];
      if (k.startsWith("#x")) return String.fromCodePoint(parseInt(k.slice(2), 16));
      if (k.startsWith("#")) return String.fromCodePoint(Number(k.slice(1)));
      return m;
    })
    .replace(/[ \t ]+/g, " ")
    .trim();
}

function parseHtmlTables(html: string): RawRow[] {
  const out: RawRow[] = [];
  for (const table of html.match(/<table[\s\S]*?<\/table>/gi) ?? []) {
    const rows = (table.match(/<tr[\s\S]*?<\/tr>/gi) ?? []).map((tr) => (tr.match(/<t[hd][^>]*>[\s\S]*?<\/t[hd]>/gi) ?? []).map((c) => htmlText(c)));
    const headerIdx = rows.findIndex((r) => r.length >= 2);
    if (headerIdx < 0) continue;
    const headers = rows[headerIdx].map((h, i) => h || `col${i + 1}`);
    const records = rows.slice(headerIdx + 1).filter((r) => r.length >= 2).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ""])));
    out.push(...rowsFromRecords(records));
  }
  return out;
}

/** Last resort: any line that names a phone and shows a dollar price. */
function parseTextLines(text: string): RawRow[] {
  const out: RawRow[] = [];
  for (const line of text.split(/\n+/)) {
    if (line.length > 300 || !/[a-z]/i.test(line)) continue;
    const m = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?/.exec(line);
    if (!m) continue;
    const price = parsePrice(m[0]);
    const text = line.slice(0, m.index).replace(/[:\-–—|]+\s*$/, "").trim();
    if (price !== null && text) out.push({ text, storageGb: parseStorage(text), priceCents: price });
  }
  return out;
}

export function parseFeed(body: string, contentType = ""): ParseResult {
  const ct = contentType.toLowerCase();
  const trimmed = body.trimStart();
  if (ct.includes("json") || /^[[{]/.test(trimmed)) {
    try {
      return { format: "JSON", rows: parseJson(JSON.parse(body)) };
    } catch {
      /* not JSON after all */
    }
  }
  if (ct.includes("html") || /^<(!doctype|html|head|body|table|div)/i.test(trimmed)) {
    const rows = parseHtmlTables(body);
    if (rows.length) return { format: "HTML_TABLE", rows };
    return { format: "TEXT", rows: parseTextLines(htmlText(body.replace(/<\/(p|div|li|tr|h\d)>/gi, "\n"))) };
  }
  const csv = parseCsv(body);
  if (csv.length) return { format: "CSV", rows: csv };
  return { format: "TEXT", rows: parseTextLines(body) };
}
