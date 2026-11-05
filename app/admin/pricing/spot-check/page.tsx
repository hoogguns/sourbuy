import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { previewOffers } from "@/lib/admin/preview";
import { gbLabel, usd } from "@/lib/paths";
import { Card, Flash, PageTitle, Pill, SubmitButton, Table, Td, btnCls, btnGhost, inputCls } from "@/components/admin/ui";
import { approveAllUnflagged, saveBasis } from "../../_actions/pricing";

interface BasisRow {
  id: string; slug: string; model: string; gb: number | null; amount_cents: number; status: string;
  note: string | null; retail_cents: number | null; release: Date | null; locked: boolean;
}

export default async function SpotCheckPage({ searchParams }: { searchParams: Promise<{ review?: string; ok?: string; err?: string; q?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const rows = await db()<BasisRow[]>`
    select b.id, m.slug, m.name model, s.capacity_gb gb, b.amount_cents, b.status, o.notes note, m.release_date release, b.locked,
      (select price_cents from app.retail_prices rp where rp.model_id = b.model_id and rp.storage_id = b.storage_id and rp.condition is null) retail_cents
    from app.resale_basis b
    join app.device_models m on m.id = b.model_id
    left join app.model_storage s on s.id = b.storage_id
    left join app.price_observations o on o.id = b.derived_from
    where b.status <> 'RETIRED'
    order by m.release_date desc nulls first, m.name, s.capacity_gb nulls first`;
  const flagged = (r: BasisRow) => r.gb === null || (r.note ?? "").includes("ANOMALY");
  const pending = rows.filter((r) => r.status === "PENDING_REVIEW");
  const pendingOk = pending.filter((r) => !flagged(r));
  const [pub] = await db()<{ id: string; version: number }[]>`select id, version from app.pricing_rule_sets where status = 'PUBLISHED'`;

  // A fixed, spread-out sample: every k-th unflagged pending value, so the spot-check covers old and new phones.
  const k = Math.max(1, Math.floor(pendingOk.length / 8));
  const sample = pendingOk.filter((_, i) => i % k === 0).slice(0, 8);
  const preview = pub && sample.length ? await previewOffers(pub.id, sample.map((r): [string, number, string[]] => [r.slug, r.gb!, []])) : [];
  const review = sp.review === "all";
  const q = (sp.q ?? "").toLowerCase();
  const listed = review ? rows.filter((r) => !q || r.model.toLowerCase().includes(q)) : rows.filter(flagged);

  return (
    <div className="space-y-6">
      <PageTitle sub={<>Every market value offers are priced from. New and changed ones arrive through <Link className="font-bold underline" href="/admin/market">Market values</Link>. Nothing is offered to customers until its value is approved — unpriced phones and storage sizes are hidden. Changing a number here sets it by hand and locks it 🔒, so the daily check never replaces it.</>}>
        Spot-check &amp; publish
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />

      {pending.length > 0 && !review && (
        <Card title={`Step 1 — spot-check ${sample.length} of ${pendingOk.length} waiting prices`}>
          <p className="mb-3 text-sm text-stone">
            Live rules v{pub?.version}: Great condition, 100% battery, unlocked, same-day area. If every row looks right, publish them all. If even one is off, review the full list.
          </p>
          <Table head={["Phone", "Market value", "Mail-in", "Drop-off", "Courier", "Our retail"]}>
            {preview.map((r, i) => (
              <tr key={r.label}>
                <Td className="font-semibold">{r.label}</Td>
                <Td>{usd(r.marketCents)}</Td>
                {r.standard === null ? <Td className="text-stone">{r.note}</Td> : <><Td className="font-bold text-forest">{usd(r.standard)}</Td><Td>{usd(r.dropoff)}</Td><Td>{usd(r.courier)}</Td></>}
                {r.standard === null && <><Td /><Td /></>}
                <Td>{usd(sample[i].retail_cents)}</Td>
              </tr>
            ))}
          </Table>
          <div className="mt-5 flex flex-wrap gap-3">
            <form action={approveAllUnflagged}>
              <SubmitButton confirm={`Publish all ${pendingOk.length} unflagged market values? Those phones start getting instant offers right away.`}>
                All good — publish {pendingOk.length} prices
              </SubmitButton>
            </form>
            <Link href="/admin/pricing/spot-check?review=all" className={btnGhost}>One&rsquo;s off — review them all</Link>
          </div>
          <p className="mt-3 text-sm text-stone">Want different percentages instead? Change them in <Link href="/admin/pricing" className="font-bold underline">Buyback pricing</Link> — the spot-check recalculates.</p>
        </Card>
      )}

      {pending.length === 0 && !review && (
        <Card><p>Nothing waiting. {rows.length} market values are live. <Link className="font-bold underline" href="/admin/pricing/spot-check?review=all">Edit any of them</Link>.</p></Card>
      )}

      <Card title={review ? "Every market value" : `Needs your eye (${listed.length})`}>
        {review ? (
          <form className="mb-4 flex flex-wrap gap-2" action="/admin/pricing/spot-check">
            <input type="hidden" name="review" value="all" />
            <input name="q" defaultValue={sp.q} placeholder="Filter by model" className={`${inputCls} max-w-xs`} aria-label="Filter by model" />
            <button className={btnGhost}>Filter</button>
            {pendingOk.length > 0 && <Link href="/admin/pricing/spot-check" className={btnCls}>Back to spot-check</Link>}
          </form>
        ) : (
          <p className="mb-3 text-sm text-stone">
            These never publish in bulk: storage tiers selling for less than a smaller tier (a quirk in the imported data), and new models with only a model-wide average. Set a value you trust, then approve.
          </p>
        )}
        <Table head={["Phone", "Status", "Market value", "Our retail", ""]}>
          {listed.map((r) => (
            <tr key={r.id}>
              <Td>
                <span className="font-semibold">{r.model} {r.gb ? gbLabel(r.gb) : "(all sizes)"}</span>
                {flagged(r) && <span className="block text-xs text-sour">{r.gb === null ? "Model-wide average only — thin data" : "Cheaper than a smaller tier in the imported data"}</span>}
              </Td>
              <Td><Pill s={r.status} />{r.locked && <span className="block text-xs text-stone">🔒 set by you</span>}</Td>
              <Td>
                <form id={`b-${r.id}`} action={saveBasis} className="flex items-center gap-1">
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="return" value={review ? `/admin/pricing/spot-check?review=all${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}` : "/admin/pricing/spot-check"} />
                  <span aria-hidden>$</span>
                  <input name="amountUsd" defaultValue={r.amount_cents / 100} inputMode="decimal" className={`${inputCls} w-24`} aria-label={`Market value for ${r.model} ${r.gb ?? ""}`} />
                </form>
              </Td>
              <Td>{usd(r.retail_cents)}</Td>
              <Td>
                <div className="flex gap-2">
                  <SubmitButtonFor form={`b-${r.id}`} intent="approve" label={r.status === "APPROVED" ? "Save" : "Approve"} />
                  {r.status === "APPROVED" && <SubmitButtonFor form={`b-${r.id}`} intent="hide" label="Hide" ghost />}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

function SubmitButtonFor({ form, intent, label, ghost }: { form: string; intent: string; label: string; ghost?: boolean }) {
  return (
    <button type="submit" form={form} name="intent" value={intent} className={ghost ? btnGhost : btnCls}>
      {label}
    </button>
  );
}
