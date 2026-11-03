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
  ["/admin/inventory", "Inventory"],
  ["/admin/pricing", "Buyback pricing"],
  ["/admin/pricing/spot-check", "Spot-check"],
  ["/admin/retail", "Retail prices"],
  ["/admin/import", "Spreadsheets"],
  ["/admin/catalog", "Catalog"],
  ["/admin/settings", "Settings"],
  ["/admin/audit", "Audit log"],
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdminPage();
  const [c] = await db()<{ challenges: number; alerts: number }[]>`
    select (select count(*)::int from app.price_challenges where status in ('NEW','NEEDS_INFO','IN_REVIEW')) challenges,
           (select count(*)::int from app.admin_notifications where acknowledged_at is null) alerts`;
  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-4">
      <nav aria-label="Admin" className="-mx-4 mb-6 overflow-x-auto border-b border-forest/10 px-4">
        <ul className="flex min-w-max gap-1 pb-2">
          {NAV.map(([href, label]) => (
            <li key={href}>
              <Link href={href} className="tap relative inline-flex items-center rounded-full px-3 text-sm font-bold text-forest hover:bg-mist">
                {label}
                {href === "/admin" && c.alerts > 0 && <Badge n={c.alerts} />}
                {href === "/admin/challenges" && c.challenges > 0 && <Badge n={c.challenges} />}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}

function Badge({ n }: { n: number }) {
  return (
    <span className="relative ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-sour px-1 text-[11px] font-extrabold text-white">
      <span className="absolute inset-0 rounded-full bg-sour opacity-60 motion-safe:animate-ping" aria-hidden />
      <span className="relative">{n}</span>
    </span>
  );
}
