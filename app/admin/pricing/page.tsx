import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { previewOffers } from "@/lib/admin/preview";
import { adjAmountOut, LOCKS, pctOut, usdOut } from "@/lib/admin/params";
import { BATTERY_BUCKETS, CONDITIONS, type Adjustment, type RuleSetParams } from "@/lib/pricing/types";
import { usd } from "@/lib/paths";
import { Card, Field, Flash, PageTitle, Pill, SubmitButton, Table, Td, btnGhost, inputCls } from "@/components/admin/ui";
import { discardDraft, publishDraft, saveDraftParams, saveRepairRule, startDraft } from "../_actions/pricing";

const BAT_LABEL: Record<string, string> = { "100": "100%", "96_99": "96–99%", "94_95": "94–95%", "90_93": "90–93%", "85_89": "85–89%", BELOW_85: "Below 85%", UNKNOWN: "Not sure" };

function AdjInputs({ prefix, a, disabled, withMin }: { prefix: string; a: Adjustment; disabled: boolean; withMin?: boolean }) {
  return (
    <div className="flex gap-2">
      <select name={`${prefix}_type`} defaultValue={a.type} disabled={disabled} className={`${inputCls} w-24`} aria-label="Type">
        <option value="FIXED">$</option>
        <option value="PERCENT">%</option>
      </select>
      <input name={`${prefix}_amount`} defaultValue={adjAmountOut(a)} disabled={disabled} inputMode="decimal" className={`${inputCls} w-24`} aria-label="Amount" />
      {withMin && <input name={`${prefix}_min`} defaultValue={a.minCents ? usdOut(a.minCents) : ""} disabled={disabled} inputMode="decimal" placeholder="min $" className={`${inputCls} w-24`} aria-label="Minimum dollars" />}
    </div>
  );
}

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const sets = await db()<{ id: string; version: number; status: string; params: RuleSetParams; published_at: Date | null; notes: string | null }[]>`
    select id, version, status, params, published_at, notes from app.pricing_rule_sets where status in ('PUBLISHED','DRAFT') order by version`;
  const pub = sets.find((s) => s.status === "PUBLISHED");
  const draft = sets.find((s) => s.status === "DRAFT");
  const shown = draft ?? pub;
  if (!shown) return <PageTitle>No published rule set</PageTitle>;
  const p = shown.params;
  const editing = !!draft;

  const rules = await db()<{ id: string; defect_code: string; name: string; model: string | null; adjustment_type: string; amount: string; min_cents: number | null; max_cents: number | null; validated: boolean }[]>`
    select r.id, r.defect_code, d.name, m.name model, r.adjustment_type, r.amount, r.min_cents, r.max_cents, r.validated
    from app.repair_cost_rules r join app.defect_types d on d.code = r.defect_code left join app.device_models m on m.id = r.model_id
    where r.rule_set_id = ${shown.id} order by d.sort, m.name nulls first`;

  const [pubPreview, draftPreview] = await Promise.all([pub ? previewOffers(pub.id) : [], draft ? previewOffers(draft.id) : []]);

  return (
    <div className="space-y-6">
      <PageTitle sub="Every change lands in a draft first. Published versions are frozen, so every quote can always show exactly which rules priced it.">
        Buyback pricing
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            Live: <strong>v{pub?.version}</strong> <Pill s="PUBLISHED" />
            {draft && <> · Editing: <strong>v{draft.version}</strong> <Pill s="DRAFT" /></>}
          </p>
          <div className="flex flex-wrap gap-2">
            {!draft && <form action={startDraft}><SubmitButton>Start a draft to edit</SubmitButton></form>}
            {draft && <form action={publishDraft}><SubmitButton confirm={`Publish v${draft.version}? New quotes will use it immediately.`}>Publish v{draft.version}</SubmitButton></form>}
            {draft && <form action={discardDraft}><SubmitButton className={btnGhost} confirm="Throw away this draft?">Discard draft</SubmitButton></form>}
          </div>
        </div>
      </Card>

      <Card title={draft ? "Preview: live vs. draft" : "What the live rules pay"}>
        <p className="mb-3 text-sm text-stone">Great condition, 100% battery, unlocked, paid off, same-day area. Uses pending market values too, so you can preview before publishing them.</p>
        <Table head={["Phone", "Market", "Mail-in", "Drop-off", "Courier", ...(draft ? ["Draft mail-in", "Draft drop-off", "Draft courier"] : [])]}>
          {pubPreview.map((r, i) => {
            const d = draftPreview[i];
            return (
              <tr key={r.label}>
                <Td className="font-semibold">{r.label}</Td>
                <Td>{usd(r.marketCents)}</Td>
                {r.standard === null ? <Td className="text-stone" >{r.note}</Td> : <><Td>{usd(r.standard)}</Td><Td>{usd(r.dropoff)}</Td><Td>{usd(r.courier)}</Td></>}
                {r.standard === null && <><Td /><Td /></>}
                {d && (d.standard === null ? <><Td className="text-stone">{d.note}</Td><Td /><Td /></> : <>
                  <Td className={d.standard !== r.standard ? "font-bold text-forest" : ""}>{usd(d.standard)}</Td>
                  <Td className={d.dropoff !== r.dropoff ? "font-bold text-forest" : ""}>{usd(d.dropoff)}</Td>
                  <Td className={d.courier !== r.courier ? "font-bold text-forest" : ""}>{usd(d.courier)}</Td></>)}
              </tr>
            );
          })}
        </Table>
      </Card>

      <form action={saveDraftParams}>
        <Card title={`Offer rules ${editing ? `(draft v${draft!.version})` : `(live v${pub!.version} — start a draft to change)`}`}>
          <fieldset disabled={!editing} className="space-y-6">
            <div>
              <h3 className="font-bold">How far below market value each method pays</h3>
              <p className="text-sm text-stone">Market value = the approved Swappa-based value for that model and storage. Repairs, battery and lock deductions come off after this.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Field label="Standard mail-in (% below market)"><input name="standardPct" defaultValue={pctOut(p.marketPercent?.standard)} inputMode="decimal" className={inputCls} /></Field>
                <Field label="Same-day drop-off (% below market)"><input name="dropoffPct" defaultValue={pctOut(p.marketPercent?.dropoff)} inputMode="decimal" className={inputCls} /></Field>
                <Field label="Same-day courier (% below market)"><input name="courierPct" defaultValue={pctOut(p.marketPercent?.courier)} inputMode="decimal" className={inputCls} /></Field>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Minimum margin per phone ($)" hint="Protects cheap phones where a % would be pennies."><input name="minMarginUsd" defaultValue={usdOut(p.minProfitCents)} inputMode="decimal" className={inputCls} /></Field>
              <Field label="Minimum offer ($)" hint="Below this we offer free recycling instead."><input name="minOfferUsd" defaultValue={usdOut(p.minOfferCents)} inputMode="decimal" className={inputCls} /></Field>
              <Field label="Quotes valid for (days)"><input name="quoteValidDays" defaultValue={p.quoteValidDays} inputMode="numeric" className={inputCls} /></Field>
            </div>
            <div>
              <h3 className="font-bold">Cosmetic condition (% of market value)</h3>
              <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {CONDITIONS.map((c) => <Field key={c} label={c.toLowerCase()}><input name={`cond_${c}`} defaultValue={pctOut(p.conditionMultipliers[c])} inputMode="decimal" className={inputCls} /></Field>)}
              </div>
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <h3 className="font-bold">Battery health deductions</h3>
                <div className="mt-2 space-y-2">
                  {BATTERY_BUCKETS.map((b) => (
                    <div key={b} className="flex items-center justify-between gap-3"><span className="text-sm">{BAT_LABEL[b]}</span><AdjInputs prefix={`bat_${b}`} a={p.batteryDeductions[b]} disabled={!editing} /></div>
                  ))}
                </div>
              </div>
              <div>
                <h3 className="font-bold">Carrier lock deductions</h3>
                <div className="mt-2 space-y-2">
                  {LOCKS.map((l) => (
                    <div key={l} className="flex items-center justify-between gap-3"><span className="text-sm">{l.toLowerCase()}</span><AdjInputs prefix={`lock_${l}`} a={p.carrierLock[l]} disabled={!editing} withMin /></div>
                  ))}
                </div>
              </div>
            </div>
          </fieldset>
          {editing && <div className="mt-6"><SubmitButton>Save draft</SubmitButton></div>}
        </Card>
      </form>

      <Card title={<span id="repairs">Repair costs {editing ? `(draft v${draft!.version})` : "(live)"}</span>}>
        <p className="mb-3 text-sm text-stone">$ amounts are fixed; % is a share of market value with optional min/max in dollars. Tick &ldquo;validated&rdquo; once you&rsquo;ve confirmed a real repair price — customers see &ldquo;estimated&rdquo; until then.</p>
        <Table head={["Defect", "Model", "Type", "Amount", "Min $", "Max $", "Validated", ""]}>
          {rules.map((r) => (
            <tr key={r.id}>
              <Td className="font-semibold">{r.name}</Td>
              <Td>{r.model ?? "All models"}</Td>
              {editing ? (
                <>
                  <Td><select form={`rr-${r.id}`} name="type" defaultValue={r.adjustment_type} className={`${inputCls} w-20`} aria-label="Type"><option value="FIXED">$</option><option value="PERCENT">%</option></select></Td>
                  <Td><input form={`rr-${r.id}`} name="amount" defaultValue={r.adjustment_type === "PERCENT" ? pctOut(Number(r.amount)) : usdOut(Number(r.amount))} inputMode="decimal" className={`${inputCls} w-24`} aria-label="Amount" /></Td>
                  <Td><input form={`rr-${r.id}`} name="min" defaultValue={r.min_cents === null ? "" : usdOut(r.min_cents)} inputMode="decimal" className={`${inputCls} w-20`} aria-label="Min" /></Td>
                  <Td><input form={`rr-${r.id}`} name="max" defaultValue={r.max_cents === null ? "" : usdOut(r.max_cents)} inputMode="decimal" className={`${inputCls} w-20`} aria-label="Max" /></Td>
                  <Td><input form={`rr-${r.id}`} type="checkbox" name="validated" defaultChecked={r.validated} className="h-5 w-5" aria-label="Validated" /></Td>
                  <Td>
                    <form id={`rr-${r.id}`} action={saveRepairRule}><input type="hidden" name="id" value={r.id} /><SubmitButton className={btnGhost}>Save</SubmitButton></form>
                  </Td>
                </>
              ) : (
                <>
                  <Td>{r.adjustment_type === "PERCENT" ? "%" : "$"}</Td>
                  <Td>{r.adjustment_type === "PERCENT" ? `${pctOut(Number(r.amount))}%` : usd(Number(r.amount))}</Td>
                  <Td>{r.min_cents === null ? "" : usd(r.min_cents)}</Td>
                  <Td>{r.max_cents === null ? "" : usd(r.max_cents)}</Td>
                  <Td>{r.validated ? "Yes" : "Estimate"}</Td>
                  <Td />
                </>
              )}
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
