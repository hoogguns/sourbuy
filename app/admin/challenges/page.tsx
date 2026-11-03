import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { usd } from "@/lib/paths";
import { Card, PageTitle, Pill, Table, Td } from "@/components/admin/ui";

export default async function ChallengesPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const rows = await db()<{ id: string; ticket_ref: string; status: string; competitor_name: string; competitor_offer_cents: number; ours: number | null; model: string | null; created_at: Date }[]>`
    select c.id, c.ticket_ref, c.status, c.competitor_name, c.competitor_offer_cents, q.standard_offer_cents ours, q.inputs->>'model' model, c.created_at
    from app.price_challenges c join app.quotes q on q.id = c.quote_id
    where ${!!sp.all} or c.status in ('NEW','IN_REVIEW','NEEDS_INFO')
    order by (c.status = 'NEW') desc, c.created_at desc limit 200`;
  const now = Date.now();
  return (
    <div className="space-y-6">
      <PageTitle sub="Target: answer within 12 hours. Approving sets a revised offer on the ticket; the original quote stays untouched for the record.">Price challenges</PageTitle>
      <Card>
        <p className="mb-3 text-sm"><Link className="font-bold underline" href={sp.all ? "/admin/challenges" : "/admin/challenges?all=1"}>{sp.all ? "Show open only" : "Show all, including closed"}</Link></p>
        <Table head={["Ticket", "Phone", "Them", "Us (mail-in)", "Gap", "Status", "Age"]}>
          {rows.map((r) => {
            const hrs = Math.floor((now - r.created_at.getTime()) / 3_600_000);
            return (
              <tr key={r.id}>
                <Td><Link href={`/admin/challenges/${r.id}`} className="font-bold underline">{r.ticket_ref}</Link></Td>
                <Td>{r.model}</Td>
                <Td>{r.competitor_name} {usd(r.competitor_offer_cents)}</Td>
                <Td>{usd(r.ours)}</Td>
                <Td className="font-bold">{r.ours === null ? "—" : usd(r.competitor_offer_cents - r.ours)}</Td>
                <Td><Pill s={r.status} /></Td>
                <Td className={hrs >= 12 && ["NEW", "IN_REVIEW"].includes(r.status) ? "font-bold text-sour" : ""}>{hrs < 1 ? "<1h" : `${hrs}h`}</Td>
              </tr>
            );
          })}
        </Table>
        {rows.length === 0 && <p className="mt-3 text-stone">No open challenges. Either our prices are great or nobody&rsquo;s noticed yet.</p>}
      </Card>
    </div>
  );
}
