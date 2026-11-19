import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { gbLabel, storeBase, usd } from "@/lib/paths";
import { listSourceLabel } from "@/lib/retail/pricing";
import { Card, Flash, PageTitle, SubmitButton, Table, Td, btnGhost, inputCls } from "@/components/admin/ui";
import { regenerateRetail, setRetailPrice } from "../_actions/retail";

export default async function RetailPricesPage({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const rows = await db()<{ model_id: string; storage_id: string; model: string; gb: number; price_cents: number | null; source: string | null; market_cents: number | null; listed: number; stocked: number; updated_at: Date | null }[]>`
    select m.id model_id, s.id storage_id, m.name model, s.capacity_gb gb, rp.price_cents, rp.source, rp.updated_at,
      (select o.amount_cents from app.price_observations o where o.storage_id = s.id and o.price_type = 'USED_RESALE' and o.source_name = 'Swappa' order by o.observed_at desc limit 1) market_cents,
      (select count(*)::int from app.inventory_items i where i.storage_id = s.id and i.status = 'LISTED') listed,
      (select count(*)::int from app.inventory_items i where i.storage_id = s.id and i.status in ('INTAKE', 'REFURBISHING', 'READY')) stocked
    from app.device_models m join app.model_storage s on s.model_id = m.id
    left join app.retail_prices rp on rp.model_id = m.id and rp.storage_id = s.id and rp.condition is null
    where ${q} = '' or m.name ilike ${"%" + q + "%"}
    order by m.release_date desc nulls first, m.name, s.capacity_gb`;
  const base = storeBase();

  return (
    <div className="space-y-6">
      <PageTitle sub="List prices for the hidden store, per model and storage. A phone with no price never shows in the store. Every phone we buy is stocked automatically; if its model has no price yet, one is made from the market. Per-phone overrides live on each inventory item.">
        Retail prices
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-stone">
            Store address: {base ? <Link className="font-bold text-forest underline" href={base}>{base}</Link> : <strong>off (set RETAIL_PATH)</strong>} · not linked anywhere, not in the sitemap, sent with noindex.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/export?kind=RETAIL_LIST" className={btnGhost}>Download as spreadsheet</Link>
            <form action={regenerateRetail} className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="overwrite" className="h-4 w-4" /> include hand-set prices</label>
              <SubmitButton confirm="Recalculate list prices from the latest Swappa data, rounded to the nearest $X9?">Refresh from market (×$X9)</SubmitButton>
            </form>
          </div>
        </div>
      </Card>
      <Card>
        <form className="mb-4 flex gap-2" action="/admin/retail">
          <input name="q" defaultValue={q} placeholder="Filter by model" className={`${inputCls} max-w-xs`} aria-label="Filter by model" />
          <button className={btnGhost}>Filter</button>
        </form>
        <Table head={["Phone", "Swappa", "Our price", "Source", "Listed", "Not listed yet", ""]}>
          {rows.map((r) => {
            const fid = `rp-${r.storage_id}`;
            return (
              <tr key={r.storage_id}>
                <Td className="font-semibold">{r.model} {gbLabel(r.gb)}</Td>
                <Td>{usd(r.market_cents)}</Td>
                <Td>
                  <form id={fid} action={setRetailPrice} className="flex items-center gap-1">
                    <input type="hidden" name="modelId" value={r.model_id} />
                    <input type="hidden" name="storageId" value={r.storage_id} />
                    <input type="hidden" name="return" value={`/admin/retail${q ? `?q=${encodeURIComponent(q)}` : ""}`} />
                    <span aria-hidden>$</span>
                    <input name="priceUsd" defaultValue={r.price_cents === null ? "" : r.price_cents / 100} placeholder="hidden" inputMode="decimal" className={`${inputCls} w-24`} aria-label={`Price for ${r.model} ${gbLabel(r.gb)}`} />
                  </form>
                </Td>
                <Td className="text-xs text-stone">{listSourceLabel(r.source)}</Td>
                <Td>{r.listed}</Td>
                <Td>{r.stocked ? <Link className="underline" href={`/admin/inventory?q=${encodeURIComponent(r.model)}`}>{r.stocked}</Link> : 0}</Td>
                <Td><button form={fid} className={btnGhost}>Save</button></Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
}
