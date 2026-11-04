import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { gbLabel } from "@/lib/paths";
import { Card, Field, Flash, PageTitle, SubmitButton, btnGhost, inputCls } from "@/components/admin/ui";
import { addInventory } from "../../_actions/retail";

export default async function NewInventoryPage({ searchParams }: { searchParams: Promise<{ model?: string; ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const sql = db();
  const models = await sql<{ id: string; slug: string; name: string }[]>`select id, slug, name from app.device_models order by release_date desc nulls first, name`;
  const model = models.find((m) => m.slug === sp.model);
  const storages = model ? await sql<{ id: string; gb: number }[]>`select id, capacity_gb gb from app.model_storage where model_id = ${model.id} order by capacity_gb` : [];
  const colors = model ? await sql<{ id: string; name: string }[]>`select id, name from app.model_colors where model_id = ${model.id} order by sort` : [];
  const carriers = await sql<{ code: string; name: string }[]>`select code, name from app.carriers order by name`;

  return (
    <div className="max-w-2xl space-y-6">
      <PageTitle sub="Pick the model first; storage and colors then match what that model actually came in.">Add a phone</PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      <Card>
        <form action="/admin/inventory/new" className="flex gap-2">
          <select name="model" defaultValue={model?.slug ?? ""} className={inputCls} aria-label="Model" required>
            <option value="" disabled>Choose a model</option>
            {models.map((m) => <option key={m.slug} value={m.slug}>{m.name}</option>)}
          </select>
          <button className={btnGhost}>Next</button>
        </form>
      </Card>
      {model && (
        <form action={addInventory}>
          <Card title={model.name}>
            <input type="hidden" name="modelId" value={model.id} />
            <input type="hidden" name="modelSlug" value={model.slug} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Storage">
                <select name="storageId" required className={inputCls}>{storages.map((s) => <option key={s.id} value={s.id}>{gbLabel(s.gb)}</option>)}</select>
              </Field>
              <Field label="Color">
                <select name="colorId" className={inputCls}><option value="">Unknown</option>{colors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              </Field>
              <Field label="Condition">
                <select name="condition" required defaultValue="GREAT" className={inputCls}>{["EXCELLENT", "GREAT", "GOOD", "FAIR"].map((c) => <option key={c} value={c}>{c.toLowerCase()}</option>)}</select>
              </Field>
              <Field label="Battery health %"><input name="battery" inputMode="numeric" className={inputCls} /></Field>
              <Field label="Original carrier">
                <select name="carrier" className={inputCls}><option value="">Unknown</option>{carriers.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
              </Field>
              <Field label="Lock status">
                <select name="lock" className={inputCls}><option value="UNKNOWN">Not checked</option><option value="UNLOCKED">Unlocked</option><option value="LOCKED">Locked</option></select>
              </Field>
              <Field label="What we paid ($)"><input name="costUsd" inputMode="decimal" className={inputCls} /></Field>
              <Field label="IMEI (optional)" hint="Stored as a keyed hash plus the last 4 digits — never in full.">
                <input name="imei" inputMode="numeric" autoComplete="off" maxLength={17} className={inputCls} />
              </Field>
              <Field label="Status">
                <select name="status" defaultValue="INTAKE" className={inputCls}>{["INTAKE", "REFURBISHING", "READY", "LISTED"].map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}</select>
              </Field>
              <Field label="Location (shelf, bin…)"><input name="location" className={inputCls} /></Field>
            </div>
            <div className="mt-4"><Field label="Notes"><textarea name="notes" rows={3} className={inputCls} /></Field></div>
            <div className="mt-5"><SubmitButton>Add to inventory</SubmitButton></div>
          </Card>
        </form>
      )}
    </div>
  );
}
