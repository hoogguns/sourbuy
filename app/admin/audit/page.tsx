import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { Card, PageTitle, Pager, SearchBox, Table, Td } from "@/components/admin/ui";

const PER = 100;

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const page = Math.max(1, Number(sp.page) || 1);
  const rows = await db()<{ id: number; actor: string; action: string; entity: string; entity_id: string | null; before: unknown; after: unknown; at: Date }[]>`
    select id, actor, action, entity, entity_id, before, after, at from app.audit_log
    where ${q} = '' or action ilike ${"%" + q + "%"} or entity ilike ${"%" + q + "%"} or entity_id = ${q}
    order by at desc limit ${PER + 1} offset ${(page - 1) * PER}`;
  const short = (v: unknown) => { const s = v === null ? "" : JSON.stringify(v); return s.length > 160 ? s.slice(0, 160) + "…" : s; };
  return (
    <div className="space-y-6">
      <PageTitle sub="Every admin change, with what it was before and after.">Audit log</PageTitle>
      <Card>
        <SearchBox action="/admin/audit" q={q} placeholder="Action, table, or ID" />
        <Table head={["When", "Who", "What", "Record", "Before → after"]}>
          {rows.slice(0, PER).map((r) => (
            <tr key={r.id}>
              <Td className="whitespace-nowrap">{r.at.toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "short", timeStyle: "short" })}</Td>
              <Td className="text-xs">{r.actor.startsWith("admin:") ? "admin" : r.actor}</Td>
              <Td className="font-semibold">{r.action.toLowerCase().replace(/_/g, " ")}</Td>
              <Td className="text-xs">{r.entity}<span className="block break-all text-stone">{r.entity_id}</span></Td>
              <Td className="max-w-md break-all font-mono text-xs text-stone">{short(r.before)}{r.before !== null && r.after !== null ? " → " : ""}{short(r.after)}</Td>
            </tr>
          ))}
        </Table>
        <Pager base={`/admin/audit${q ? `?q=${encodeURIComponent(q)}` : ""}`} page={page} more={rows.length > PER} />
      </Card>
    </div>
  );
}
