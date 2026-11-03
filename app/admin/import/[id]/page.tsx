import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { changedRows, type PreviewRow } from "@/lib/admin/import";
import { usd } from "@/lib/paths";
import { Card, Flash, PageTitle, Pill, SubmitButton, Table, Td, btnGhost } from "@/components/admin/ui";
import { applyImport, discardImport } from "../../_actions/retail";

export default async function ImportBatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string; all?: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [b] = await db()<{ id: string; kind: string; filename: string | null; status: string; preview: PreviewRow[]; created_at: Date }[]>`
    select id, kind, filename, status, preview, created_at from app.price_import_batches where id = ${id}`;
  if (!b) notFound();
  const errors = b.preview.filter((r) => r.error);
  const changes = changedRows(b.preview);
  const shown = sp.all ? b.preview : [...errors, ...changes];

  return (
    <div className="space-y-6">
      <PageTitle sub={`${b.filename ?? "Upload"} · ${b.created_at.toLocaleString("en-US", { timeZone: "America/Denver" })}`}>
        Upload preview <Pill s={b.status} />
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      <Card>
        <p>
          <strong>{changes.length}</strong> change{changes.length === 1 ? "" : "s"}, <strong>{b.preview.length - changes.length - errors.length}</strong> unchanged,{" "}
          <strong className={errors.length ? "text-sour" : ""}>{errors.length}</strong> row{errors.length === 1 ? "" : "s"} with problems (skipped).
        </p>
        {b.status === "PREVIEW" && (
          <div className="mt-4 flex flex-wrap gap-3">
            <form action={applyImport.bind(null, b.id)}>
              <SubmitButton confirm={`Apply ${changes.length} changes now?`}>Apply {changes.length} change{changes.length === 1 ? "" : "s"}</SubmitButton>
            </form>
            <form action={discardImport.bind(null, b.id)}><SubmitButton className={btnGhost}>Discard</SubmitButton></form>
          </div>
        )}
      </Card>
      <Card>
        <div className="mb-3 flex gap-3 text-sm">
          <Link className="font-bold underline" href={`/admin/import/${b.id}`}>Changes &amp; problems</Link>
          <Link className="font-bold underline" href={`/admin/import/${b.id}?all=1`}>Every row</Link>
        </div>
        <Table head={["Line", "Item", "Now", "New", "Note"]}>
          {shown.map((r) => (
            <tr key={`${r.line}-${r.key}`} className={r.error ? "bg-sour/5" : ""}>
              <Td>{r.line}</Td>
              <Td className="font-semibold">{r.label}</Td>
              <Td>{usd(r.oldCents)}</Td>
              <Td className={r.oldCents !== r.newCents && !r.error ? "font-bold text-forest" : ""}>{r.error ? "" : r.newCents === null ? "hide" : usd(r.newCents)}</Td>
              <Td className={r.error ? "text-sour" : "text-stone"}>{r.error ?? (r.oldCents === r.newCents ? "no change" : "")}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
