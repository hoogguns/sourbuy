import Link from "next/link";
import { storeBase, gbLabel, usd } from "@/lib/paths";
import { storeItems } from "@/lib/retail/store";

export default async function StoreHome({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const sp = await searchParams;
  const base = storeBase();
  const items = await storeItems();
  return (
    <div>
      <h1 className="text-4xl font-extrabold tracking-tight text-forest">Inspected iPhones, honestly graded.</h1>
      <p className="mt-2 max-w-2xl text-ink/75">Every phone here came through our own inspection. The grade and battery health are what we measured, not what we hope.</p>
      {sp.err === "gone" && <p role="alert" className="mt-4 rounded-xl bg-sour/10 p-3 font-semibold text-sour">That one just sold or was pulled. Here&rsquo;s what&rsquo;s still available.</p>}
      {items.length === 0 ? (
        <p className="mt-10 rounded-2xl bg-white p-6 text-ink/70">Nothing listed right now. Check back soon.</p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((i) => (
            <li key={i.id}>
              <Link href={`${base}/item/${i.stock_ref}`} className="block rounded-[var(--radius-card)] border border-forest/10 bg-white p-5 hover:border-forest/40">
                <p className="text-lg font-extrabold">{i.model}</p>
                <p className="text-ink/70">{gbLabel(i.gb)}{i.color ? ` · ${i.color}` : ""}</p>
                <p className="mt-2 text-sm text-stone">{i.condition.toLowerCase()} condition{i.battery_health ? ` · battery ${i.battery_health}%` : ""}{i.lock_status === "UNLOCKED" ? " · unlocked" : ""}</p>
                <p className="mt-3 text-2xl font-extrabold text-forest">{usd(i.price_cents)}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
