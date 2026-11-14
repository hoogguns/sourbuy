import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const NAV: [string, string][] = [
  ["/admin", "Overview"],
  ["/admin/visitors", "Visitors"],
  ["/admin/challenges", "Challenges"],
  ["/admin/quotes", "Quotes"],
  ["/admin/orders", "Orders"],
  ["/admin/photos", "Photos"],
  ["/admin/inventory", "Inventory"],
  ["/admin/shipping", "Shipping"],
  ["/admin/payouts", "Payouts"],
  ["/admin/pricing", "Buyback pricing"],
  ["/admin/pricing/spot-check", "Spot-check"],
  ["/admin/market", "Market values"],
  ["/admin/retail", "Retail prices"],
  ["/admin/import", "Spreadsheets"],
  ["/admin/catalog", "Catalog"],
  ["/admin/settings", "Settings"],
  ["/admin/helpers", "Helper keys"],
  ["/admin/audit", "Audit log"],
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdminPage();
  const [c] = await db()<{ challenges: number; alerts: number; orders: number; photos: number; market: number }[]>`
    select (select count(*)::int from app.price_challenges where status in ('NEW','NEEDS_INFO','IN_REVIEW')) challenges,
           (select count(*)::int from app.admin_notifications where acknowledged_at is null) alerts,
           (select count(*)::int from app.transactions where status = 'QUOTE_ACCEPTED') orders,
           (select count(*)::int from app.photos where review_status = 'NEW') photos,
           (select count(*)::int from app.market_proposals where status = 'PENDING') market`;
  const badge: Record<string, number> = { "/admin": c.alerts, "/admin/challenges": c.challenges, "/admin/orders": c.orders, "/admin/photos": c.photos, "/admin/market": c.market };
  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-4">
      <nav aria-label="Admin" className="-mx-4 mb-6 overflow-x-auto border-b border-forest/10 px-4">
        <ul className="flex min-w-max gap-1 pb-2">
          {NAV.map(([href, label]) => (
            <li key={href}>
              <Link href={href} className="tap relative inline-flex items-center rounded-full px-3 text-sm font-bold text-forest hover:bg-mist">
                {label}
                {badge[href] > 0 && <Badge n={badge[href]} calm={href === "/admin/photos" || href === "/admin/market"} />}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}

function Badge({ n, calm }: { n: number; calm?: boolean }) {
  return (
    <span className={`relative ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-extrabold ${calm ? "bg-lemon text-forest" : "bg-sour text-white"}`}>
      {!calm && <span className="absolute inset-0 rounded-full bg-sour opacity-60 motion-safe:animate-ping" aria-hidden />}
      <span className="relative">{n}</span>
    </span>
  );
}
