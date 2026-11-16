import "server-only";
import { db, transaction } from "@/lib/db";
import { getSetting, invalidateCatalog } from "@/lib/data";
import type { MarketOrigin } from "@/lib/market-label";
import { decide, type Candidate, type CurrentValue } from "./decide";
import { fetchFeed } from "./fetch";
import { formulaValue, type FormulaTier } from "./formula";
import { applyOffset, matchRows, type CatalogEntry } from "./match";
import { parseFeed } from "./parse";
import { cleanFormulaSettings, cleanRules, formulaFor } from "./settings";

/**
 * The once-a-day market check (also behind the "Check now" button):
 *  1. read every enabled price source Brandon pasted in, and remember what each one says
 *  2. for every phone + storage size we quote: take the source's price (with his offset), or the
 *     automatic estimate when no source lists it
 *  3. compare with today's value and apply, propose or ignore the change (rules in decide.ts)
 */

export interface StorageRow {
  model_id: string;
  model: string;
  slug: string;
  /** the formula key: the manufacturer slug for phones, "<slug>-tablet" for tablets */
  manufacturer: string;
  release_date: Date | null;
  storage_id: string;
  gb: number;
  msrp: number | null;
}

export async function loadMarketCatalog(): Promise<StorageRow[]> {
  return [
    ...(await db()<StorageRow[]>`
    select m.id model_id, m.name model, m.slug, m.release_date, s.id storage_id, s.capacity_gb gb,
      -- The formula's numbers are kept per manufacturer, and per kind of device: "apple" is iPhones, "apple-tablet" iPads.
      case when m.category_slug = 'phone' then mf.slug else mf.slug || '-' || m.category_slug end manufacturer,
      (select o.amount_cents from app.price_observations o
        where o.storage_id = s.id and o.price_type = 'LAUNCH_MSRP' and o.amount_cents is not null
        order by o.observed_at desc limit 1) msrp
    from app.device_models m
    join app.manufacturers mf on mf.id = m.manufacturer_id
    join app.model_storage s on s.model_id = m.id
    where m.quoting_enabled
    order by m.release_date desc nulls last, m.name, s.capacity_gb`),
  ];
}

export function toCatalogEntries(rows: StorageRow[]): CatalogEntry[] {
  const by = new Map<string, CatalogEntry>();
  for (const r of rows) {
    const e = by.get(r.model_id) ?? { modelId: r.model_id, name: r.model, slug: r.slug, storages: [] };
    e.storages.push({ id: r.storage_id, gb: r.gb });
    by.set(r.model_id, e);
  }
  return [...by.values()];
}

interface SourceRow {
  id: string;
  name: string;
  url: string;
  adjust_pct: string;
  adjust_cents: number;
  row_filter: string | null;
}

/** Read one source and store what it says. Returns an error message or null. */
async function refreshSource(src: SourceRow, catalog: CatalogEntry[]): Promise<string | null> {
  try {
    const res = await fetchFeed(src.url);
    const parsed = parseFeed(res.body, res.contentType);
    const report = matchRows(parsed.rows, catalog, src.row_filter);
    if (!report.matched.length) {
      throw new Error(
        parsed.rows.length
          ? `Read ${parsed.rows.length} prices but none matched a phone we buy (filter: ${src.row_filter || "none"}).`
          : "Couldn't find any prices on that page. CSV, JSON, a table, or lines like \"iPhone 14 Pro 256GB $412\" all work."
      );
    }
    const names = new Map(catalog.map((c) => [c.modelId, c.name]));
    await transaction(async (tx) => {
      for (const m of report.matched) {
        await tx`
          insert into app.market_source_prices (source_id, storage_id, amount_cents, rows)
          values (${src.id}, ${m.storageId}, ${m.priceCents}, ${m.rows})
          on conflict (source_id, storage_id) do update set
            amount_cents = excluded.amount_cents, rows = excluded.rows, seen_at = now(),
            changed_at = case when app.market_source_prices.amount_cents <> excluded.amount_cents then now() else app.market_source_prices.changed_at end`;
      }
      const summary = {
        format: parsed.format,
        rowsRead: report.rowsRead,
        rowsUsed: report.rowsUsed,
        matched: report.matched.length,
        unmatched: report.unmatched,
        sample: report.matched.slice(0, 60).map((m) => ({ phone: names.get(m.modelId), gb: m.gb, cents: m.priceCents, rows: m.rows })),
      };
      await tx`update app.market_sources set last_checked_at = now(), last_ok_at = now(), last_status = 'OK', last_error = null,
        last_report = ${tx.json(summary as never)} where id = ${src.id}`;
    });
    return null;
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await db()`update app.market_sources set last_checked_at = now(), last_status = 'ERROR', last_error = ${msg} where id = ${src.id}`;
    return `${src.name}: ${msg}`;
  }
}

interface BasisRow {
  id: string;
  storage_id: string;
  amount_cents: number;
  origin: MarketOrigin;
  source_id: string | null;
  status: string;
  locked: boolean;
}
interface ProposalRow {
  id: string;
  storage_id: string;
  amount_cents: number;
  origin: "FEED" | "FORMULA";
  source_id: string | null;
  status: string;
}

export interface RunSummary {
  applied: number;
  proposed: number;
  unchanged: number;
  errors: string[];
}

const g = globalThis as unknown as { __sbMarketRunning?: boolean };

export async function runMarketUpdate(trigger: "SCHEDULE" | "ADMIN", today = new Date()): Promise<RunSummary> {
  if (g.__sbMarketRunning) return { applied: 0, proposed: 0, unchanged: 0, errors: ["A check is already running."] };
  g.__sbMarketRunning = true;
  const sql = db();
  const out: RunSummary = { applied: 0, proposed: 0, unchanged: 0, errors: [] };
  let runId: number | null = null;
  try {
    const [run] = await sql<{ id: number }[]>`insert into app.market_runs (trigger) values (${trigger}) returning id`;
    runId = run.id;
    const formula = cleanFormulaSettings(await getSetting<unknown>("market_formula", null));
    const rules = cleanRules(await getSetting<unknown>("market_rules", null));
    const rows = await loadMarketCatalog();
    const catalog = toCatalogEntries(rows);

    // 1. sources
    const sources = await sql<SourceRow[]>`select id, name, url, adjust_pct, adjust_cents, row_filter from app.market_sources where enabled order by priority, created_at`;
    for (const s of sources) {
      const err = await refreshSource(s, catalog);
      if (err) out.errors.push(err);
    }

    // 2. the best candidate per storage size: a source price (fresh within 3 days, so one bad night
    //    doesn't flip everything to the estimate), else the formula
    const feed = await sql<{ storage_id: string; amount_cents: number; source_id: string; adjust_pct: string; adjust_cents: number }[]>`
      select p.storage_id, p.amount_cents, p.source_id, s.adjust_pct, s.adjust_cents
      from app.market_source_prices p join app.market_sources s on s.id = p.source_id
      where s.enabled and p.seen_at > now() - interval '3 days'
      order by s.priority, s.created_at`;
    const fromFeed = new Map<string, Candidate>();
    for (const f of feed) {
      if (!fromFeed.has(f.storage_id))
        fromFeed.set(f.storage_id, { cents: applyOffset(f.amount_cents, Number(f.adjust_pct), f.adjust_cents), origin: "FEED", sourceId: f.source_id });
    }
    const tiersByModel = new Map<string, FormulaTier[]>();
    for (const r of rows) tiersByModel.set(r.model_id, [...(tiersByModel.get(r.model_id) ?? []), { gb: r.gb, launchMsrpCents: r.msrp }]);

    const bases = await sql<BasisRow[]>`select id, storage_id, amount_cents, origin, source_id, status, locked from app.resale_basis where status <> 'RETIRED' and storage_id is not null`;
    const current = new Map(bases.map((b) => [b.storage_id, b]));
    const proposals = await sql<ProposalRow[]>`
      select distinct on (storage_id) id, storage_id, amount_cents, origin, source_id, status
      from app.market_proposals where status in ('PENDING','DISMISSED','APPLIED') order by storage_id, created_at desc`;
    const lastProposal = new Map(proposals.map((p) => [p.storage_id, p]));

    // 3. decide
    for (const r of rows) {
      const cand: Candidate | null =
        fromFeed.get(r.storage_id) ??
        (formula.enabled
          ? (() => {
              const c = formulaValue(formulaFor(formula, r.manufacturer), r.release_date, tiersByModel.get(r.model_id) ?? [], r.gb, today);
              return c === null ? null : { cents: c, origin: "FORMULA" as const, sourceId: null };
            })()
          : null);
      if (!cand) continue;
      const b = current.get(r.storage_id);
      const cur: CurrentValue | null = b ? { cents: b.amount_cents, origin: b.origin, sourceId: b.source_id, approved: b.status === "APPROVED", locked: b.locked } : null;
      const d = decide(cur, cand, rules);
      const last = lastProposal.get(r.storage_id);
      // Already waiting, or Brandon already said no to exactly this number from this source.
      const same = (p: ProposalRow | undefined) =>
        !!p && p.status !== "APPLIED" && p.amount_cents === cand.cents && p.origin === cand.origin && (p.source_id ?? null) === (cand.sourceId ?? null);

      if (d.action === "APPLY") {
        await transaction(async (tx) => {
          if (b) await tx`update app.resale_basis set status = 'RETIRED' where id = ${b.id}`;
          await tx`insert into app.resale_basis (model_id, storage_id, amount_cents, status, origin, source_id, approved_at, changed_at)
            values (${r.model_id}, ${r.storage_id}, ${cand.cents}, 'APPROVED', ${cand.origin}, ${cand.sourceId}, now(), now())`;
          await tx`update app.market_proposals set status = 'SUPERSEDED', decided_at = now() where storage_id = ${r.storage_id} and status = 'PENDING'`;
          await tx`insert into app.audit_log (actor, action, entity, entity_id, before, after)
            values ('system', 'MARKET_VALUE_AUTO_APPLIED', 'resale_basis', ${r.storage_id},
              ${tx.json((b ? { cents: b.amount_cents, origin: b.origin } : null) as never)}, ${tx.json({ cents: cand.cents, origin: cand.origin, reason: d.reason } as never)})`;
        });
        out.applied++;
      } else if (d.action === "PROPOSE") {
        if (same(last)) {
          out.unchanged++;
          continue;
        }
        await transaction(async (tx) => {
          await tx`update app.market_proposals set status = 'SUPERSEDED', decided_at = now() where storage_id = ${r.storage_id} and status = 'PENDING'`;
          await tx`insert into app.market_proposals (model_id, storage_id, amount_cents, origin, source_id, current_cents, reason)
            values (${r.model_id}, ${r.storage_id}, ${cand.cents}, ${cand.origin}, ${cand.sourceId}, ${b?.amount_cents ?? null}, ${d.reason})`;
        });
        out.proposed++;
      } else {
        // Nothing to do. A proposal that's no longer needed (the price came back) is withdrawn.
        if (last?.status === "PENDING") await sql`update app.market_proposals set status = 'SUPERSEDED', decided_at = now() where id = ${last.id}`;
        out.unchanged++;
      }
    }

    if (out.proposed > 0) {
      const [open] = await sql<{ n: number }[]>`select count(*)::int n from app.admin_notifications where type = 'MARKET_REVIEW' and acknowledged_at is null`;
      if (!open.n) {
        await sql`insert into app.admin_notifications (type, title, preview, urgent)
          values ('MARKET_REVIEW', 'Market values need a look', ${`${out.proposed} new or changed market values are waiting in Market values.`}, false)`;
      }
    }
    if (out.applied > 0) invalidateCatalog();
  } catch (e) {
    out.errors.push((e as Error).message.slice(0, 300));
  } finally {
    if (runId !== null)
      await sql`update app.market_runs set finished_at = now(), applied = ${out.applied}, proposed = ${out.proposed}, unchanged = ${out.unchanged}, errors = ${out.errors}
        where id = ${runId}`.catch(() => undefined);
    g.__sbMarketRunning = false;
  }
  return out;
}

/** Brandon's yes: make proposals live. Values he set by hand in the meantime are left alone. */
export async function applyProposals(ids: string[] | "ALL", adminUserId: string, actor: string): Promise<number> {
  const n = await transaction(async (tx) => {
    type P = { id: string; model_id: string; storage_id: string; amount_cents: number; origin: string; source_id: string | null };
    const list =
      ids === "ALL"
        ? await tx<P[]>`select id, model_id, storage_id, amount_cents, origin, source_id from app.market_proposals where status = 'PENDING' for update`
        : await tx<P[]>`select id, model_id, storage_id, amount_cents, origin, source_id from app.market_proposals where status = 'PENDING' and id = any(${ids}::uuid[]) for update`;
    let done = 0;
    for (const p of list) {
      const [b] = await tx<{ id: string; amount_cents: number; origin: string; locked: boolean }[]>`
        select id, amount_cents, origin, locked from app.resale_basis where storage_id = ${p.storage_id} and status <> 'RETIRED' for update`;
      if (b?.locked) {
        await tx`update app.market_proposals set status = 'SUPERSEDED', decided_at = now() where id = ${p.id}`;
        continue;
      }
      if (b) await tx`update app.resale_basis set status = 'RETIRED' where id = ${b.id}`;
      await tx`insert into app.resale_basis (model_id, storage_id, amount_cents, status, origin, source_id, approved_by, approved_at, changed_at)
        values (${p.model_id}, ${p.storage_id}, ${p.amount_cents}, 'APPROVED', ${p.origin}, ${p.source_id}, ${adminUserId}, now(), now())`;
      await tx`update app.market_proposals set status = 'APPLIED', decided_at = now(), decided_by = ${adminUserId} where id = ${p.id}`;
      await tx`insert into app.audit_log (actor, action, entity, entity_id, before, after)
        values (${actor}, 'MARKET_VALUE_APPROVED', 'resale_basis', ${p.storage_id},
          ${tx.json((b ? { cents: b.amount_cents, origin: b.origin } : null) as never)}, ${tx.json({ cents: p.amount_cents, origin: p.origin } as never)})`;
      done++;
    }
    if (done) await tx`update app.admin_notifications set acknowledged_at = now(), read_at = coalesce(read_at, now()) where type = 'MARKET_REVIEW' and acknowledged_at is null
      and not exists (select 1 from app.market_proposals where status = 'PENDING')`;
    return done;
  });
  invalidateCatalog();
  return n;
}

export async function dismissProposals(ids: string[] | "ALL", adminUserId: string, actor: string): Promise<number> {
  return transaction(async (tx) => {
    const rows =
      ids === "ALL"
        ? await tx<{ id: string }[]>`update app.market_proposals set status = 'DISMISSED', decided_at = now(), decided_by = ${adminUserId} where status = 'PENDING' returning id`
        : await tx<{ id: string }[]>`update app.market_proposals set status = 'DISMISSED', decided_at = now(), decided_by = ${adminUserId}
            where status = 'PENDING' and id = any(${ids}::uuid[]) returning id`;
    await tx`insert into app.audit_log (actor, action, entity, entity_id, after) values (${actor}, 'MARKET_PROPOSALS_DISMISSED', 'market_proposals', null, ${tx.json({ count: rows.length } as never)})`;
    await tx`update app.admin_notifications set acknowledged_at = now() where type = 'MARKET_REVIEW' and acknowledged_at is null
      and not exists (select 1 from app.market_proposals where status = 'PENDING')`;
    return rows.length;
  });
}
