import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { photosEnabled } from "@/lib/photos";
import { Card, Flash, PageTitle } from "@/components/admin/ui";
import { PhotoGrid, type AdminPhoto } from "@/components/admin/PhotoGrid";

export const dynamic = "force-dynamic";

type Row = AdminPhoto & { quote_id: string; quote_number: string; model: string | null };

export default async function PhotoReviewPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; all?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const rows = await db()<Row[]>`
    select p.id, p.kind, p.review_status, p.created_at, p.width, p.height, q.id quote_id, q.quote_number, q.inputs->>'model' model
    from app.photos p join app.quotes q on q.id = p.quote_id
    where ${sp.all ? true : false} or p.review_status = 'NEW'
    order by p.created_at desc limit 120`;
  // A plain array type, not the database library's row-list type (spreading turns one into the other).
  const byQuote = new Map<string, Row[]>();
  for (const r of rows) byQuote.set(r.quote_id, [...(byQuote.get(r.quote_id) ?? []), r]);
  const returnTo = sp.all ? "/admin/photos?all=1" : "/admin/photos";

  return (
    <div className="max-w-5xl space-y-6">
      <PageTitle sub="Customer photos, newest first. Compare them with what the customer declared before you buy a label.">Photo reviews</PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      {!photosEnabled() && <p className="rounded-xl bg-lemon p-3 text-sm font-semibold">Photo uploads are off until SUPABASE_SECRET_KEY is set on the server.</p>}
      <p className="text-sm"><Link className="font-bold underline" href={sp.all ? "/admin/photos" : "/admin/photos?all=1"}>{sp.all ? "Show only unreviewed" : "Show all photos"}</Link></p>
      {byQuote.size === 0 && <p className="text-stone">Nothing waiting for review.</p>}
      {[...byQuote.entries()].map(([qid, list]) => (
        <Card key={qid} title={<Link className="underline" href={`/admin/quotes/${qid}`}>{list[0].quote_number} · {list[0].model}</Link>}>
          <PhotoGrid photos={list} returnTo={returnTo} />
        </Card>
      ))}
    </div>
  );
}
