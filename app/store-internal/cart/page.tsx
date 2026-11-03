import Link from "next/link";
import { gbLabel, storeBase, usd } from "@/lib/paths";
import { cartContents, cartId } from "@/lib/retail/store";
import { getSetting } from "@/lib/data";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { removeFromCart } from "../actions";

const ERR: Record<string, string> = {
  changed: "Something in your cart just sold or changed price. We've updated it — take another look.",
  empty: "Your cart is empty.",
  full: "Ten phones is our per-order limit. Reach out if you need more.",
  dupe: "That order was already placed.",
};

export default async function CartPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const sp = await searchParams;
  const base = storeBase();
  const { items, unavailable } = await cartContents(await cartId());
  const shipping = await getSetting<number>("retail_shipping_cents", 0);
  const subtotal = items.reduce((s, i) => s + i.price_cents, 0);
  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-extrabold tracking-tight text-forest">Your cart</h1>
      {sp.err && ERR[sp.err] && <p role="alert" className="mt-4 rounded-xl bg-sour/10 p-3 font-semibold text-sour">{ERR[sp.err]}</p>}
      {unavailable > 0 && <p className="mt-4 rounded-xl bg-lemon p-3 text-sm">{unavailable} item{unavailable === 1 ? " is" : "s are"} no longer available and won&rsquo;t be included.</p>}
      {items.length === 0 ? (
        <p className="mt-6 text-ink/70">Nothing here yet. <Link href={base} className="font-bold underline">Browse phones</Link>.</p>
      ) : (
        <>
          <ul className="mt-6 divide-y divide-forest/10 rounded-2xl border border-forest/10 bg-white">
            {items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <Link href={`${base}/item/${i.stock_ref}`} className="font-bold underline">{i.model} {gbLabel(i.gb)}</Link>
                  <p className="text-sm text-stone">{i.condition.toLowerCase()}{i.color ? ` · ${i.color}` : ""}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-extrabold text-forest">{usd(i.price_cents)}</span>
                  <form action={removeFromCart.bind(null, i.id)}><SubmitButton className="tap rounded-full border-2 border-forest/30 px-3 text-sm font-bold text-forest">Remove</SubmitButton></form>
                </div>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-1 text-right">
            <div><dt className="inline text-stone">Subtotal </dt><dd className="inline font-semibold">{usd(subtotal)}</dd></div>
            <div><dt className="inline text-stone">Shipping </dt><dd className="inline font-semibold">{shipping ? usd(shipping) : "Free"}</dd></div>
            <div><dt className="inline text-stone">Sales tax </dt><dd className="inline font-semibold">Calculated when payments go live</dd></div>
          </dl>
          <Link href={`${base}/checkout`} className="tap mt-6 flex w-full items-center justify-center rounded-full bg-forest py-3 text-lg font-extrabold text-lime">Checkout</Link>
        </>
      )}
    </div>
  );
}
