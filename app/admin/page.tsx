import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { storeBase, usd } from "@/lib/paths";
import { Card, PageTitle, SubmitButton, btnGhost } from "@/components/admin/ui";
import { ackAllNotifications, ackNotification } from "./_actions/ops";

const LINK: Record<string, (id: string) => string> = {
  PRICE_CHALLENGE: (id) => `/admin/challenges/${id}`,
  MANUAL_REVIEW: (id) => `/admin/quotes/${id}`,
  VISITOR_MESSAGE: (id) => `/admin/visitors/${id}`,
  RETAIL_ORDER: () => `/admin/orders?tab=retail`,
};

export default async function AdminHome() {
  const v = await requireAdminPage();
  const sql = db();
  const [k] = await sql<{ quotes_today: number; quotes_7d: number; offered_7d: number; open_challenges: number; pending_bases: number; live_bases: number; listed: number; inventory_value: number | null; open_orders: number; open_buybacks: number }[]>`
    select
      (select count(*)::int from app.quotes where created_at > date_trunc('day', now() at time zone 'America/Denver') at time zone 'America/Denver') quotes_today,
      (select count(*)::int from app.quotes where created_at > now() - interval '7 days') quotes_7d,
      (select count(*)::int from app.quotes where created_at > now() - interval '7 days' and status = 'OFFERED') offered_7d,
      (select count(*)::int from app.price_challenges where status in ('NEW','IN_REVIEW','NEEDS_INFO')) open_challenges,
      (select count(*)::int from app.resale_basis where status = 'PENDING_REVIEW') pending_bases,
      (select count(*)::int from app.resale_basis where status = 'APPROVED') live_bases,
      (select count(*)::int from app.inventory_items where status = 'LISTED') listed,
      (select sum(cost_cents + repair_cost_cents)::int from app.inventory_items where status not in ('SOLD','SCRAPPED')) inventory_value,
      (select count(*)::int from app.retail_orders where status in ('PENDING_PAYMENT','PAID','FULFILLING','SHIPPED') and not is_test) open_orders,
      (select count(*)::int from app.transactions where status not in ('PAID','CANCELLED')) open_buybacks`;
  const notes = await sql<{ id: string; type: string; ref_id: string | null; title: string; preview: string | null; urgent: boolean; created_at: Date }[]>`
    select id, type, ref_id, title, preview, urgent, created_at from app.admin_notifications where acknowledged_at is null order by urgent desc, created_at desc limit 50`;
  const tiles: [string, string | number, string][] = [
    ["Quotes today", k.quotes_today, "/admin/quotes"],
    ["Quotes, last 7 days", `${k.quotes_7d} (${k.offered_7d} with offers)`, "/admin/quotes"],
    ["Open price challenges", k.open_challenges, "/admin/challenges"],
    ["Prices waiting for spot-check", k.pending_bases, "/admin/pricing/spot-check"],
    ["Live buyback prices", k.live_bases, "/admin/pricing/spot-check?review=all"],
    ["Open buyback orders", k.open_buybacks, "/admin/orders"],
    ["Phones listed in store", k.listed, "/admin/inventory?status=LISTED"],
    ["Inventory at cost", usd(k.inventory_value ?? 0), "/admin/inventory"],
    ["Open store orders", k.open_orders, "/admin/orders?tab=retail"],
  ];

  return (
    <div className="space-y-6">
      <PageTitle sub={`Signed in as ${v.email}. Admin mode is on — customers never see any of this.`}>Overview</PageTitle>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {tiles.map(([label, value, href]) => (
          <Link key={label} href={href} className="rounded-2xl border border-forest/10 bg-white p-4 hover:border-forest/40">
            <p className="text-sm text-stone">{label}</p>
            <p className="mt-1 text-2xl font-extrabold text-forest">{value}</p>
          </Link>
        ))}
      </div>

      <Card title={<span className="flex items-center gap-2">Alerts {notes.length > 0 && <span className="rounded-full bg-sour px-2 text-sm text-white">{notes.length}</span>}</span>}>
        {notes.length === 0 ? <p className="text-stone">All caught up.</p> : (
          <>
            <ul className="divide-y divide-forest/10">
              {notes.map((n) => (
                <li key={n.id} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${n.urgent ? "border-l-4 border-sour pl-3" : ""}`}>
                  <div>
                    {n.ref_id && LINK[n.type] ? <Link href={LINK[n.type](n.ref_id)} className="font-bold underline">{n.title}</Link> : <p className="font-bold">{n.title}</p>}
                    {n.preview && <p className="text-sm text-ink/70">{n.preview}</p>}
                    <p className="text-xs text-stone">{n.created_at.toLocaleString("en-US", { timeZone: "America/Denver" })}</p>
                  </div>
                  <form action={ackNotification.bind(null, n.id)}><SubmitButton className={btnGhost}>Got it</SubmitButton></form>
                </li>
              ))}
            </ul>
            <form action={ackAllNotifications} className="mt-3"><SubmitButton className={btnGhost} confirm="Mark every alert as seen?">Mark all as seen</SubmitButton></form>
          </>
        )}
      </Card>

      <Card title="Hidden store">
        <p className="text-sm text-ink/80">
          {storeBase() ? <>Lives at <Link href={storeBase()} className="font-bold underline">{storeBase()}</Link>. No links point to it, it&rsquo;s not in the sitemap or robots.txt, and every page is sent with noindex. Checkout makes test orders until a payment provider is connected.</> : <>Off. Set <code>RETAIL_PATH</code> on the server (12+ random characters) to switch it on.</>}
        </p>
      </Card>
    </div>
  );
}
