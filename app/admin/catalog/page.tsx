import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { Card, Flash, PageTitle, Pill, SubmitButton, Table, Td, btnGhost } from "@/components/admin/ui";
import { setQuoting, setResearch } from "../_actions/ops";

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const sql = db();
  const models = await sql<{ slug: string; name: string; release_date: Date | null; quoting_enabled: boolean; skus: number; tiers: number; live: number; verification: string }[]>`
    select m.slug, m.name, m.release_date, m.quoting_enabled,
      (select count(*)::int from app.skus k where k.model_id = m.id) skus,
      (select count(*)::int from app.model_storage s where s.model_id = m.id) tiers,
      (select count(*)::int from app.resale_basis b where b.model_id = m.id and b.status = 'APPROVED') live,
      m.color_verification verification
    from app.device_models m order by m.release_date desc nulls first, m.name`;
  const research = await sql<{ id: string; entity_ref: string; field: string; description: string; reference_url: string | null }[]>`
    select id, entity_ref, field, description, reference_url from app.research_queue where status in ('OPEN','IN_PROGRESS') order by entity_ref, field limit 300`;
  return (
    <div className="space-y-6">
      <PageTitle sub="A model shows to customers only when instant quotes are on AND at least one storage size has a live market value.">Catalog</PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      <Card>
        <Table head={["Model", "Released", "SKUs", "Live prices", "Instant quotes", ""]}>
          {models.map((m) => (
            <tr key={m.slug}>
              <Td className="font-semibold">{m.name}<span className="block text-xs text-stone">{m.slug}</span></Td>
              <Td>{m.release_date?.toISOString().slice(0, 10) ?? "—"}</Td>
              <Td>{m.skus}</Td>
              <Td className={m.live === 0 ? "text-sour" : ""}>{m.live}/{m.tiers}</Td>
              <Td><Pill s={m.quoting_enabled ? "APPROVED" : "CLOSED"} /></Td>
              <Td>
                <form action={setQuoting.bind(null, m.slug, !m.quoting_enabled)}>
                  <SubmitButton className={btnGhost}>{m.quoting_enabled ? "Turn off" : "Turn on"}</SubmitButton>
                </form>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title={<span id="research">Facts still to confirm ({research.length})</span>}>
        <p className="mb-3 text-sm text-stone">Catalog details we couldn&rsquo;t verify against Apple ourselves. Nothing here was guessed into a price — they&rsquo;re flagged so you can confirm them.</p>
        <Table head={["Model", "What", "Source to check", ""]}>
          {research.map((r) => (
            <tr key={r.id}>
              <Td className="font-semibold">{r.entity_ref}</Td>
              <Td>{r.description}</Td>
              <Td>{r.reference_url && <a href={r.reference_url} target="_blank" rel="noopener noreferrer" className="break-all text-sm underline">{new URL(r.reference_url).hostname}</a>}</Td>
              <Td>
                <div className="flex gap-2">
                  <form action={setResearch.bind(null, r.id, "RESOLVED")}><SubmitButton className={btnGhost}>Confirmed</SubmitButton></form>
                  <form action={setResearch.bind(null, r.id, "WONT_FIX")}><SubmitButton className={btnGhost}>Skip</SubmitButton></form>
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
