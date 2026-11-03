import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { gbLabel, usd } from "@/lib/paths";
import { Card, PageTitle, Pager, Pill, SearchBox, Table, Td } from "@/components/admin/ui";

const PER = 50;

export default async function QuotesPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; status?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const status = ["OFFERED", "NO_OFFER", "MANUAL_REVIEW"].includes(sp.status ?? "") ? sp.status! : "";
  const page = Math.max(1, Number(sp.page) || 1);
  const rows = await db()<{ id: string; quote_number: string; status: string; model: string | null; gb: number | null; color: string | null; condition: string | null; standard_offer_cents: number | null; zip: string | null; same_day_eligible: boolean; created_at: Date; signed_in: boolean }[]>`
    select id, quote_number, status, inputs->>'model' model, (inputs->>'storageGb')::int gb, inputs->>'color' color, inputs->>'condition' condition,
      standard_offer_cents, zip, same_day_eligible, created_at, user_id is not null signed_in
    from app.quotes
    where (${status} = '' or status = ${status})
      and (${q} = '' or quote_number ilike ${"%" + q + "%"} or inputs->>'model' ilike ${"%" + q + "%"} or zip = ${q})
    order by created_at desc limit ${PER + 1} offset ${(page - 1) * PER}`;
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}) }).toString();
  return (
    <div className="space-y-6">
      <PageTitle sub="Every quote is frozen exactly as it was offered. Open one to see the breakdown or start a buyback order for it.">Quotes</PageTitle>
      <Card>
        <SearchBox action="/admin/quotes" q={q} placeholder="Quote number, model, or ZIP">
          <select name="status" defaultValue={status} className="rounded-xl border-2 border-forest/20 bg-white px-3 py-2" aria-label="Status">
            <option value="">Any result</option><option value="OFFERED">Offered</option><option value="MANUAL_REVIEW">Manual review</option><option value="NO_OFFER">No offer</option>
          </select>
        </SearchBox>
        <Table head={["Quote", "When", "Phone", "Condition", "Mail-in", "ZIP", "Result"]}>
          {rows.slice(0, PER).map((r) => (
            <tr key={r.id}>
              <Td><Link className="font-bold underline" href={`/admin/quotes/${r.id}`}>{r.quote_number}</Link>{r.signed_in && <span className="block text-xs text-stone">signed-in customer</span>}</Td>
              <Td>{r.created_at.toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "short", timeStyle: "short" })}</Td>
              <Td>{r.model} {r.gb ? gbLabel(r.gb) : ""} <span className="text-stone">{r.color}</span></Td>
              <Td>{r.condition?.toLowerCase()}</Td>
              <Td className="font-bold">{usd(r.standard_offer_cents)}</Td>
              <Td>{r.zip}{r.same_day_eligible && <span className="block text-xs text-forest">same-day area</span>}</Td>
              <Td><Pill s={r.status} /></Td>
            </tr>
          ))}
        </Table>
        <Pager base={`/admin/quotes${qs ? `?${qs}` : ""}`} page={page} more={rows.length > PER} />
      </Card>
    </div>
  );
}
