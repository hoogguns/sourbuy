import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { Card, Field, Flash, PageTitle, Pill, SubmitButton, Table, Td, btnGhost, inputCls } from "@/components/admin/ui";
import { uploadImport } from "../_actions/retail";

const KINDS: [string, string, string][] = [
  ["RETAIL_LIST", "Store list prices", "model_slug, storage_gb, condition (blank = any), price_usd. Blank price hides that phone."],
  ["INVENTORY_PRICE", "Per-phone price overrides", "stock_ref, price_usd. Blank clears the override (falls back to the list price)."],
  ["RESALE_BASIS", "Buyback market values", "model_slug, storage_gb, market_usd. Uploaded values go live as approved — offers follow your buyback percentages."],
];

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const batches = await db()<{ id: string; kind: string; filename: string | null; status: string; rows_total: number; rows_valid: number; created_at: Date }[]>`
    select id, kind, filename, status, rows_total, rows_valid, created_at from app.price_import_batches order by created_at desc limit 30`;
  return (
    <div className="space-y-6">
      <PageTitle sub="Change hundreds of prices at once: download the current sheet, edit it in Excel or Google Sheets, save as CSV, upload. You'll see every change before anything is applied.">
        Spreadsheets
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      <div className="grid gap-4 md:grid-cols-3">
        {KINDS.map(([k, t, d]) => (
          <Card key={k} title={t}>
            <p className="text-sm text-stone">{d}</p>
            <Link href={`/admin/export?kind=${k}`} className={`${btnGhost} mt-3`}>Download current sheet</Link>
          </Card>
        ))}
      </div>
      <Card title="Upload">
        <form action={uploadImport} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="This file updates…">
            <select name="kind" required className={inputCls} defaultValue="">
              <option value="" disabled>Choose one</option>
              {KINDS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </Field>
          <Field label="CSV file"><input type="file" name="file" accept=".csv,text/csv" required className={inputCls} /></Field>
          <SubmitButton>Preview changes</SubmitButton>
        </form>
      </Card>
      <Card title="Recent uploads">
        <Table head={["When", "File", "Updates", "Rows", "Status"]}>
          {batches.map((b) => (
            <tr key={b.id}>
              <Td><Link className="font-bold underline" href={`/admin/import/${b.id}`}>{b.created_at.toLocaleString("en-US", { timeZone: "America/Denver" })}</Link></Td>
              <Td>{b.filename}</Td>
              <Td>{KINDS.find(([k]) => k === b.kind)?.[1]}</Td>
              <Td>{b.rows_valid}/{b.rows_total} valid</Td>
              <Td><Pill s={b.status} /></Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
