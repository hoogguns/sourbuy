import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { getSetting } from "@/lib/data";
import { gbLabel, usd } from "@/lib/paths";
import { formatMarketDate } from "@/lib/market-label";
import { maskUrl } from "@/lib/market/fetch";
import { effectiveLaunch, fitFormula, formulaValue, monthsSince, type FormulaParams, type FormulaTier } from "@/lib/market/formula";
import { loadMarketCatalog } from "@/lib/market/job";
import { cleanFormulaSettings, cleanRules, formulaFor } from "@/lib/market/settings";
import type { RuleSetParams } from "@/lib/pricing/types";
import { Card, Field, Flash, PageTitle, Pill, SubmitButton, Table, Td, btnCls, btnGhost, inputCls } from "@/components/admin/ui";
import { approve, checkNow, deleteSource, dismiss, saveSettings, saveSource, unlock } from "../_actions/market";

export const dynamic = "force-dynamic";

const ORIGIN: Record<string, string> = { LEGACY: "Imported data", MANUAL: "Set by you", FEED: "Your source", FORMULA: "Estimate" };
const p100 = (n: number) => String(Math.round(n * 1000) / 10);

interface Proposal { id: string; model: string; gb: number; amount_cents: number; current_cents: number | null; origin: string; source: string | null; reason: string; created_at: Date }
interface Source { id: string; name: string; url: string; enabled: boolean; priority: number; adjust_pct: string; adjust_cents: number; row_filter: string | null; last_checked_at: Date | null; last_status: string | null; last_error: string | null; last_report: { format?: string; rowsRead?: number; rowsUsed?: number; matched?: number; unmatched?: string[]; sample?: { phone: string; gb: number; cents: number; rows: number }[] } | null }
interface Basis { id: string; storage_id: string; amount_cents: number; origin: string; status: string; locked: boolean; changed_at: Date; source: string | null }

export default async function MarketPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; view?: string; q?: string; source?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const sql = db();
  const formula = cleanFormulaSettings(await getSetting<unknown>("market_formula", null));
  const rules = cleanRules(await getSetting<unknown>("market_rules", null));
  const [lastRun] = await sql<{ trigger: string; started_at: Date; finished_at: Date | null; applied: number; proposed: number; unchanged: number; errors: string[] }[]>`
    select trigger, started_at, finished_at, applied, proposed, unchanged, errors from app.market_runs order by id desc limit 1`;
  const proposals = await sql<Proposal[]>`
    select p.id, m.name model, s.capacity_gb gb, p.amount_cents, p.current_cents, p.origin, ms.name source, p.reason, p.created_at
    from app.market_proposals p join app.device_models m on m.id = p.model_id join app.model_storage s on s.id = p.storage_id
    left join app.market_sources ms on ms.id = p.source_id
    where p.status = 'PENDING' order by m.release_date desc nulls last, m.name, s.capacity_gb`;
  const sources = await sql<Source[]>`select id, name, url, enabled, priority, adjust_pct, adjust_cents, row_filter, last_checked_at, last_status, last_error, last_report
    from app.market_sources order by priority, created_at`;
  const [pub] = await sql<{ params: RuleSetParams }[]>`select params from app.pricing_rule_sets where status = 'PUBLISHED'`;
  const catalog = await loadMarketCatalog();
  const bases = await sql<Basis[]>`select b.id, b.storage_id, b.amount_cents, b.origin, b.status, b.locked, b.changed_at, ms.name source
    from app.resale_basis b left join app.market_sources ms on ms.id = b.source_id where b.status <> 'RETIRED' and b.storage_id is not null`;
  const basisBy = new Map(bases.map((b) => [b.storage_id, b]));
  const manufacturers = [...new Set(catalog.map((c) => c.manufacturer))];

  // Rough mail-in offer at Great condition, so a market value can be judged by what customers would see.
  const mailIn = (cents: number) => {
    if (!pub) return null;
    const p = pub.params;
    const resale = Math.round(cents * (p.conditionMultipliers?.GREAT ?? 1));
    const margin = Math.max(Math.round(resale * (p.marketPercent?.standard ?? p.targetMarginPct)), p.minProfitCents);
    return Math.max(0, Math.floor((resale - margin) / 100) * 100);
  };

  // "Suggest from my values": fit the estimate to market values Brandon already trusts.
  const today = new Date();
  const tiers = new Map<string, FormulaTier[]>();
  for (const c of catalog) tiers.set(c.model_id, [...(tiers.get(c.model_id) ?? []), { gb: c.gb, launchMsrpCents: c.msrp }]);
  const fits = manufacturers.map((mf) => {
    const params = formulaFor(formula, mf);
    const points = catalog.flatMap((c) => {
      const b = basisBy.get(c.storage_id);
      const eff = effectiveLaunch(params, tiers.get(c.model_id) ?? [], c.gb);
      if (c.manufacturer !== mf || !b || b.status !== "APPROVED" || b.origin === "FORMULA" || !c.release_date || eff === null) return [];
      return [{ months: monthsSince(c.release_date, today), valueCents: b.amount_cents, effLaunchCents: eff }];
    });
    return { mf, params, fit: fitFormula(points, params) };
  });

  const view = sp.view === "values" ? "values" : sp.view === "settings" ? "settings" : "review";
  const q = (sp.q ?? "").toLowerCase();
  const tab = (id: string, label: string) => (
    <Link href={`/admin/market${id === "review" ? "" : `?view=${id}`}`} className={view === id ? btnCls : btnGhost}>{label}</Link>
  );

  return (
    <div className="space-y-6">
      <PageTitle sub="What a used phone sells for, before your margins. Checked once a day: your price sources first, an estimate from launch price and age where no source lists the phone. Values you type in yourself are never changed.">
        Market values
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            {lastRun ? (
              <>Last check {lastRun.started_at.toLocaleString("en-US", { timeZone: "America/Denver" })} ({lastRun.trigger === "ADMIN" ? "by you" : "nightly"}): {lastRun.applied} updated, {lastRun.proposed} suggested, {lastRun.unchanged} unchanged{lastRun.errors.length ? <span className="text-sour"> · {lastRun.errors.join(" · ")}</span> : null}{!lastRun.finished_at && " · still running"}</>
            ) : (
              "No check has run yet. The first one starts a couple of minutes after this version goes live, or press Check now."
            )}
          </p>
          <form action={checkNow}><SubmitButton>Check now</SubmitButton></form>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {tab("review", `Waiting for you (${proposals.length})`)}
          {tab("values", "All values")}
          {tab("settings", "Sources & settings")}
        </div>
      </Card>

      {view === "review" && (
        <Card title={proposals.length ? `${proposals.length} values waiting for your OK` : "Nothing waiting"}>
          {proposals.length === 0 ? (
            <p className="text-sm text-stone">Small day-to-day moves from the same source go live on their own (up to {p100(rules.maxAutoChangePct)}%). Anything bigger, brand new, or from a different source shows up here first.</p>
          ) : (
            <>
              <p className="mb-3 text-sm text-stone">Until you approve, customers keep getting offers from the current value (or none, for a size that has no value yet). &ldquo;≈ Mail-in&rdquo; is the offer for Great condition, full battery, no damage under the live rules.</p>
              <form id="proposals">
                <Table head={["", "Phone", "Now", "Suggested", "Change", "≈ Mail-in", "Why"]}>
                  {proposals.map((p) => {
                    const ch = p.current_cents ? (p.amount_cents - p.current_cents) / p.current_cents : null;
                    return (
                      <tr key={p.id}>
                        <Td><input type="checkbox" name="id" value={p.id} defaultChecked className="h-5 w-5" aria-label={`Select ${p.model} ${gbLabel(p.gb)}`} /></Td>
                        <Td className="font-semibold">{p.model} {gbLabel(p.gb)}</Td>
                        <Td>{p.current_cents ? usd(p.current_cents) : "—"}</Td>
                        <Td className="font-bold text-forest">{usd(p.amount_cents)}<span className="block text-xs font-normal text-stone">{p.origin === "FEED" ? p.source ?? "Your source" : "Estimate"}</span></Td>
                        <Td className={ch !== null && Math.abs(ch) > rules.maxAutoChangePct ? "font-bold text-sour" : ""}>{ch === null ? "new" : `${ch > 0 ? "+" : ""}${p100(ch)}%`}</Td>
                        <Td>{usd(mailIn(p.amount_cents))}</Td>
                        <Td className="text-stone">{p.reason}</Td>
                      </tr>
                    );
                  })}
                </Table>
              </form>
              <div className="mt-4 flex flex-wrap gap-3">
                <SubmitButtonFor form="proposals" action={approve} label="Approve ticked" />
                <SubmitButtonFor form="proposals" action={dismiss} label="Dismiss ticked" ghost />
                <form action={approve}><input type="hidden" name="all" value="1" /><SubmitButton className={btnGhost} confirm={`Make all ${proposals.length} live? Customers get offers from them right away.`}>Approve all {proposals.length}</SubmitButton></form>
              </div>
              <p className="mt-3 text-sm text-stone">Want a different number for one of them? Set it by hand in <Link className="font-bold underline" href="/admin/pricing/spot-check?review=all">Spot-check</Link> — hand-set values are locked and never replaced.</p>
            </>
          )}
        </Card>
      )}

      {view === "values" && (
        <Card title="Every phone we quote">
          <form className="mb-4 flex flex-wrap gap-2" action="/admin/market">
            <input type="hidden" name="view" value="values" />
            <input name="q" defaultValue={sp.q} placeholder="Filter by model" className={`${inputCls} max-w-xs`} aria-label="Filter by model" />
            <button className={btnGhost}>Filter</button>
          </form>
          <Table head={["Phone", "Market value", "From", "Changed", "Estimate today", ""]}>
            {catalog.filter((c) => !q || c.model.toLowerCase().includes(q)).map((c) => {
              const b = basisBy.get(c.storage_id);
              const est = formulaValue(formulaFor(formula, c.manufacturer), c.release_date, tiers.get(c.model_id) ?? [], c.gb, today);
              return (
                <tr key={c.storage_id}>
                  <Td className="font-semibold">{c.model} {gbLabel(c.gb)}</Td>
                  <Td>{b ? <>{usd(b.amount_cents)} {b.status !== "APPROVED" && <Pill s={b.status} />}</> : <span className="text-stone">none — hidden from customers</span>}</Td>
                  <Td>{b ? (b.origin === "FEED" ? b.source ?? ORIGIN.FEED : ORIGIN[b.origin]) : ""}{b?.locked && " 🔒"}</Td>
                  <Td>{b ? formatMarketDate(b.changed_at) : ""}</Td>
                  <Td className="text-stone">{est === null ? "no launch price" : usd(est)}</Td>
                  <Td>
                    {b?.locked && (
                      <form action={unlock}><input type="hidden" name="basisId" value={b.id} /><SubmitButton className={btnGhost} confirm="Let the daily check suggest new numbers for this one?">Unlock</SubmitButton></form>
                    )}
                  </Td>
                </tr>
              );
            })}
          </Table>
        </Card>
      )}

      {view === "settings" && (
        <>
          <Card title="Price sources">
            <p className="mb-3 text-sm text-stone">
              Paste a link to a page that lists used prices — a CSV or JSON file, a page with a price table, or a page with lines like &ldquo;iPhone 14 Pro 256GB $412&rdquo;. It&rsquo;s read once a day from our server; the full link (and any access token in it) never leaves it.
              Check the site&rsquo;s terms allow this before you add it. Your offset is applied to its prices, then your normal margins.
            </p>
            {sources.map((s) => (
              <details key={s.id} className="mb-3 rounded-xl border border-forest/10 bg-white p-4" open={sp.source === s.id}>
                <summary className="cursor-pointer">
                  <span className="font-bold">{s.name}</span> <span className="text-sm text-stone">· {maskUrl(s.url)} · {s.enabled ? "on" : "off"} · offset {p100(Number(s.adjust_pct))}%{s.adjust_cents ? ` ${s.adjust_cents > 0 ? "+" : "−"}${usd(Math.abs(s.adjust_cents))}` : ""}</span>{" "}
                  {s.last_status && <span className={`text-sm font-bold ${s.last_status === "OK" ? "text-forest" : "text-sour"}`}>{s.last_status === "OK" ? "✓ working" : "✗ last read failed"}</span>}
                </summary>
                <div className="mt-3 space-y-3 text-sm">
                  <p>
                    {s.last_checked_at ? `Last read ${s.last_checked_at.toLocaleString("en-US", { timeZone: "America/Denver" })}. ` : "Not read yet. "}
                    {s.last_status === "ERROR" && <span className="font-semibold text-sour">{s.last_error}</span>}
                    {s.last_report && s.last_status === "OK" && <>Found {s.last_report.rowsRead} prices ({s.last_report.format?.toLowerCase().replace("_", " ")}), matched {s.last_report.rowsUsed} of them to {s.last_report.matched} phone sizes.</>}
                  </p>
                  {!!s.last_report?.sample?.length && (
                    <details><summary className="cursor-pointer font-semibold">What it read</summary>
                      <ul className="mt-2 grid gap-1 sm:grid-cols-2">{s.last_report.sample.map((x) => <li key={`${x.phone}${x.gb}`}>{x.phone} {gbLabel(x.gb)}: {usd(x.cents)}{x.rows > 1 ? ` (median of ${x.rows})` : ""}</li>)}</ul>
                    </details>
                  )}
                  {!!s.last_report?.unmatched?.length && (
                    <details><summary className="cursor-pointer font-semibold">Rows it couldn&rsquo;t match ({s.last_report.unmatched.length}{s.last_report.unmatched.length >= 25 ? "+" : ""})</summary>
                      <ul className="mt-2 list-disc pl-5 text-stone">{s.last_report.unmatched.map((u) => <li key={u}>{u}</li>)}</ul>
                    </details>
                  )}
                  <SourceForm s={s} />
                  <form action={deleteSource}><input type="hidden" name="id" value={s.id} /><SubmitButton className={btnGhost} confirm={`Remove ${s.name}?`}>Remove source</SubmitButton></form>
                </div>
              </details>
            ))}
            <details className="rounded-xl border-2 border-dashed border-forest/20 p-4" open={sources.length === 0}>
              <summary className="cursor-pointer font-bold">Add a price source</summary>
              <div className="mt-3"><SourceForm /></div>
            </details>
          </Card>

          <form action={saveSettings}>
            <Card title="Automatic estimate">
              <p className="mb-3 text-sm text-stone">
                For phones no source lists: <em>value = launch price × what a nearly new one keeps × what it keeps each further year</em>, with only part of Apple&rsquo;s or Samsung&rsquo;s storage upcharge counted. It moves once a month as phones age.
              </p>
              <label className="mb-4 flex items-center gap-2 font-semibold"><input type="checkbox" name="formulaEnabled" defaultChecked={formula.enabled} className="h-5 w-5" /> Use the estimate</label>
              <FormulaInputs prefix="d_" p={formula.default} title="All phones" />
              {fits.map(({ mf, params, fit }) => (
                <div key={mf} className="mt-5 border-t border-forest/10 pt-4">
                  <input type="hidden" name="mfr" value={mf} />
                  <label className="flex items-center gap-2 font-semibold capitalize"><input type="checkbox" name={`m_${mf}_own`} defaultChecked={!!formula.byManufacturer[mf]} className="h-5 w-5" /> Own numbers for {mf}</label>
                  <FormulaInputs prefix={`m_${mf}_`} p={params} title="" />
                  <p className="mt-2 text-sm text-stone">
                    {fit
                      ? <>Fitted to your {fit.n} approved {mf} values: keeps <strong>{p100(fit.params.start)}%</strong> when nearly new, then <strong>{p100(fit.params.annual)}%</strong> a year (typical miss {p100(fit.typicalErrorPct)}%). Type those in above if you like them.</>
                      : <>Not enough approved {mf} values of different ages to suggest numbers yet.</>}
                  </p>
                </div>
              ))}
            </Card>
            <Card title="When changes go live by themselves" className="mt-6">
              <label className="mb-3 flex items-center gap-2 font-semibold"><input type="checkbox" name="autoApply" defaultChecked={rules.autoApply} className="h-5 w-5" /> Apply small changes from the same source automatically</label>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Largest automatic change (%)" hint="Bigger moves wait for you."><input name="maxAuto" defaultValue={p100(rules.maxAutoChangePct)} inputMode="decimal" className={inputCls} /></Field>
                <Field label="Ignore changes under (%)" hint="So the date only moves when the price really does."><input name="minPct" defaultValue={p100(rules.minChangePct)} inputMode="decimal" className={inputCls} /></Field>
                <Field label="…or under ($)"><input name="minUsd" defaultValue={rules.minChangeCents / 100} inputMode="decimal" className={inputCls} /></Field>
              </div>
              <p className="mt-3 text-sm text-stone">Always waiting for you, whatever these say: a phone&rsquo;s first value, a switch between sources (or from imported data to the estimate), and anything hidden.</p>
              <div className="mt-4"><SubmitButton>Save settings</SubmitButton></div>
            </Card>
          </form>
        </>
      )}
    </div>
  );
}

function FormulaInputs({ prefix, p, title }: { prefix: string; p: FormulaParams; title: string }) {
  return (
    <div>
      {title && <h3 className="mb-2 font-bold">{title}</h3>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Keeps when nearly new (%)"><input name={`${prefix}start`} defaultValue={p100(p.start)} inputMode="decimal" className={inputCls} /></Field>
        <Field label="Keeps each year after (%)"><input name={`${prefix}annual`} defaultValue={p100(p.annual)} inputMode="decimal" className={inputCls} /></Field>
        <Field label="Storage upcharge kept (%)"><input name={`${prefix}share`} defaultValue={p100(p.storageShare)} inputMode="decimal" className={inputCls} /></Field>
        <Field label="Never below (% of launch)"><input name={`${prefix}floor`} defaultValue={p100(p.floor)} inputMode="decimal" className={inputCls} /></Field>
      </div>
    </div>
  );
}

function SourceForm({ s }: { s?: Source }) {
  return (
    <form action={saveSource} className="grid gap-3 sm:grid-cols-2">
      {s && <input type="hidden" name="id" value={s.id} />}
      <Field label="Name"><input name="name" defaultValue={s?.name} required className={inputCls} /></Field>
      <Field label={s ? "New link (leave blank to keep the current one)" : "Link"} hint="https only. Paid links with a token in them are fine — it stays on the server.">
        <input name="url" type="url" inputMode="url" autoComplete="off" required={!s} placeholder="https://…" className={inputCls} />
      </Field>
      <Field label="Offset (%)" hint="e.g. -10 pays as if the market were 10% lower."><input name="adjustPct" defaultValue={s ? p100(Number(s.adjust_pct)) : "0"} inputMode="decimal" className={inputCls} /></Field>
      <Field label="Offset ($)" hint="Added after the %. Negative to subtract."><input name="adjustUsd" defaultValue={s ? s.adjust_cents / 100 : "0"} inputMode="decimal" className={inputCls} /></Field>
      <Field label="Only rows containing (optional)" hint="e.g. Unlocked, or Good — when a page lists several prices per phone."><input name="rowFilter" defaultValue={s?.row_filter ?? ""} className={inputCls} /></Field>
      <Field label="Priority" hint="Lower wins when two sources price the same phone."><input name="priority" defaultValue={s?.priority ?? 100} inputMode="numeric" className={inputCls} /></Field>
      <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="enabled" defaultChecked={s ? s.enabled : true} className="h-5 w-5" /> Read this source every day</label>
      <div className="sm:col-span-2"><SubmitButton>{s ? "Save and check now" : "Add and check now"}</SubmitButton></div>
    </form>
  );
}

function SubmitButtonFor({ form, action, label, ghost }: { form: string; action: (f: FormData) => Promise<void>; label: string; ghost?: boolean }) {
  return (
    <button type="submit" form={form} formAction={action} className={ghost ? btnGhost : btnCls}>
      {label}
    </button>
  );
}
