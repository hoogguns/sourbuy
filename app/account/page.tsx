import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { db } from "@/lib/db";
import { gbLabel, usd } from "@/lib/paths";
import { setAdminMode } from "./actions";

export const metadata: Metadata = { title: "Your account", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const ORDER_STATUS: Record<string, string> = {
  TEST_NO_PAYMENT: "Test order (no payment taken)", PENDING_PAYMENT: "Waiting for payment", PAID: "Paid", FULFILLING: "Getting it ready",
  SHIPPED: "Shipped", DELIVERED: "Delivered", CANCELLED: "Cancelled", REFUNDED: "Refunded",
};

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ admin?: string }> }) {
  const sp = await searchParams;
  const v = await getViewer();
  if (!v.userId) redirect("/login?next=/account");

  const quotes = await db()<{ quote_number: string; model: string | null; storage: number | null; color: string | null; status: string; standard_offer_cents: number | null; created_at: Date; expires_at: Date }[]>`
    select quote_number, inputs->>'model' model, (inputs->>'storageGb')::int storage, inputs->>'color' color, status,
      standard_offer_cents, created_at, expires_at
    from app.quotes where user_id = ${v.userId} order by created_at desc limit 50`;
  const orders = await db()<{ order_ref: string; status: string; total_cents: number; created_at: Date; items: number }[]>`
    select o.order_ref, o.status, o.total_cents, o.created_at, (select count(*)::int from app.retail_order_items i where i.order_id = o.id) items
    from app.retail_orders o where o.user_id = ${v.userId} order by o.created_at desc limit 50`;
  const now = new Date();

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-4xl font-extrabold tracking-tight text-forest">Your account</h1>
      <p className="mt-2 text-ink/70">Signed in as <span className="font-semibold text-ink">{v.email}</span></p>

      {v.isAdmin && (
        <section aria-labelledby="adm" className="mt-8 rounded-[var(--radius-card)] border-2 border-forest bg-lemon p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 id="adm" className="text-xl font-extrabold text-forest">Admin mode</h2>
              <p className="text-sm text-ink/75">
                {v.aal2 ? (v.adminMode ? "On. You'll see the admin tools in the header." : "Off. You're seeing the site the way customers do.") : "Verify with your authenticator app to switch admin mode on."}
              </p>
              {sp.admin === "off" && !v.adminMode && <p className="mt-1 text-sm font-semibold text-sour">Turn admin mode on to open the dashboard.</p>}
            </div>
            {v.aal2 ? (
              <form action={setAdminMode.bind(null, !v.adminMode)}>
                <button type="submit" role="switch" aria-checked={v.adminMode} aria-label="Admin mode"
                  className={`tap relative inline-flex h-11 w-20 items-center rounded-full border-2 border-forest transition ${v.adminMode ? "bg-forest" : "bg-white"}`}>
                  <span className={`absolute h-8 w-8 rounded-full transition-all ${v.adminMode ? "left-10 bg-lime" : "left-1 bg-forest"}`} />
                </button>
              </form>
            ) : (
              <Link href="/account/mfa" className="tap inline-flex items-center rounded-full bg-forest px-5 font-bold text-lime">Verify</Link>
            )}
          </div>
          {v.adminMode && <Link href="/admin" className="tap mt-3 inline-flex items-center font-bold text-forest underline">Open the dashboard →</Link>}
        </section>
      )}

      <section aria-labelledby="q" className="mt-10">
        <h2 id="q" className="text-2xl font-extrabold text-forest">Your quotes</h2>
        {quotes.length === 0 ? (
          <p className="mt-3 text-ink/70">No saved quotes yet. Quotes you get while signed in — or save from a quote page — show up here.</p>
        ) : (
          <ul className="mt-4 divide-y divide-forest/10 rounded-2xl border border-forest/10 bg-white">
            {quotes.map((q) => (
              <li key={q.quote_number} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <div>
                  <p className="font-bold">{q.model} {q.storage ? gbLabel(q.storage) : ""} <span className="font-normal text-ink/60">· {q.color}</span></p>
                  <p className="text-sm text-stone">{q.quote_number} · {q.created_at.toLocaleDateString("en-US")} · {q.expires_at < now ? "expired" : `valid until ${q.expires_at.toLocaleDateString("en-US")}`}</p>
                </div>
                <p className="text-lg font-extrabold text-forest">{q.status === "OFFERED" ? usd(q.standard_offer_cents) : q.status === "MANUAL_REVIEW" ? "Human review" : "No offer"}</p>
              </li>
            ))}
          </ul>
        )}
        <Link href="/sell" className="tap mt-4 inline-flex items-center rounded-full bg-forest px-5 font-bold text-lime">Get a new offer</Link>
      </section>

      {orders.length > 0 && (
        <section aria-labelledby="o" className="mt-10">
          <h2 id="o" className="text-2xl font-extrabold text-forest">Your orders</h2>
          <ul className="mt-4 divide-y divide-forest/10 rounded-2xl border border-forest/10 bg-white">
            {orders.map((o) => (
              <li key={o.order_ref} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <div>
                  <p className="font-bold">{o.order_ref} <span className="font-normal text-ink/60">· {o.items} item{o.items === 1 ? "" : "s"}</span></p>
                  <p className="text-sm text-stone">{o.created_at.toLocaleDateString("en-US")} · {ORDER_STATUS[o.status] ?? o.status}</p>
                </div>
                <p className="text-lg font-extrabold text-forest">{usd(o.total_cents)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form action="/auth/signout" method="post" className="mt-12">
        <button type="submit" className="tap rounded-full border-2 border-forest px-5 font-bold text-forest">Sign out</button>
      </form>
    </div>
  );
}
