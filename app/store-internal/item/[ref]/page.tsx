import Link from "next/link";
import { notFound } from "next/navigation";
import { gbLabel, storeBase, usd } from "@/lib/paths";
import { conditionBlurb, storeItems } from "@/lib/retail/store";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { addToCart } from "../../actions";

export default async function StoreItemPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  if (!/^INV-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(ref)) notFound();
  const [i] = await storeItems({ ref });
  if (!i) notFound();
  return (
    <div className="max-w-xl">
      <Link href={storeBase()} className="tap inline-flex items-center text-sm font-semibold text-forest underline">← All phones</Link>
      <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-forest">{i.model}</h1>
      <p className="mt-1 text-lg text-ink/75">{gbLabel(i.gb)}{i.color ? ` · ${i.color}` : ""}</p>
      <p className="mt-4 text-4xl font-extrabold text-forest">{usd(i.price_cents)}</p>
      <dl className="mt-6 divide-y divide-forest/10 rounded-2xl border border-forest/10 bg-white">
        {[
          ["Condition", `${i.condition.toLowerCase()} — ${conditionBlurb[i.condition] ?? ""}`],
          ["Battery health", i.battery_health ? `${i.battery_health}%` : "Checked at inspection"],
          ["Carrier", i.lock_status === "UNLOCKED" ? "Unlocked — works on any carrier" : i.lock_status === "LOCKED" ? "Carrier-locked" : "Lock status being confirmed"],
          ["Stock number", i.stock_ref],
        ].map(([k, v]) => <div key={k} className="flex justify-between gap-4 p-4"><dt className="text-stone">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}
      </dl>
      <form action={addToCart.bind(null, i.stock_ref)} className="mt-6">
        <SubmitButton className="tap w-full rounded-full bg-forest py-3 text-lg font-extrabold text-lime disabled:opacity-60">Add to cart</SubmitButton>
      </form>
    </div>
  );
}
