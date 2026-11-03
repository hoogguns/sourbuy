import Link from "next/link";
import { redirect } from "next/navigation";
import { gbLabel, storeBase, usd } from "@/lib/paths";
import { cartContents, cartId } from "@/lib/retail/store";
import { getSetting } from "@/lib/data";
import { getViewer } from "@/lib/auth";
import { newSecret } from "@/lib/security";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { placeOrder } from "../actions";

const inp = "mt-1 w-full rounded-xl border-2 border-forest/20 bg-white px-3 py-3 text-lg outline-none focus:border-forest";
const ERR: Record<string, string> = {
  payments: "Card payments aren't switched on yet, so we can't take a real order.",
  name: "Add your full name.", email: "Check your email address.", phone: "Check your phone number.", line1: "Add a street address.",
  city: "Add a city.", state: "Use the two-letter state code (e.g. UT).", zip: "Use a 5-digit ZIP code.",
};

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const sp = await searchParams;
  const base = storeBase();
  const { items } = await cartContents(await cartId());
  if (!items.length) redirect(`${base}/cart`);
  const viewer = await getViewer();
  const shipping = await getSetting<number>("retail_shipping_cents", 0);
  const subtotal = items.reduce((s, i) => s + i.price_cents, 0);
  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block"><span className="font-semibold">{label}</span><input name={name} className={inp} {...props} /></label>
  );
  return (
    <div className="max-w-xl">
      <h1 className="text-3xl font-extrabold tracking-tight text-forest">Checkout</h1>
      <ul className="mt-4 text-sm text-ink/80">{items.map((i) => <li key={i.id}>{i.model} {gbLabel(i.gb)} · {i.condition.toLowerCase()} — {usd(i.price_cents)}</li>)}</ul>
      <p className="mt-2 font-bold">Total {usd(subtotal + shipping)} <span className="font-normal text-stone">plus any sales tax</span></p>
      {sp.err && <p role="alert" className="mt-4 rounded-xl bg-sour/10 p-3 font-semibold text-sour">{ERR[sp.err] ?? "Check the form and try again."}</p>}
      <form action={placeOrder} className="mt-6 space-y-4">
        <input type="hidden" name="idem" value={newSecret()} />
        {field("name", "Full name", { required: true, autoComplete: "name" })}
        {field("email", "Email", { required: true, type: "email", autoComplete: "email", defaultValue: viewer.email ?? "" })}
        {field("phone", "Phone (optional)", { type: "tel", autoComplete: "tel" })}
        {field("line1", "Street address", { required: true, autoComplete: "address-line1" })}
        {field("line2", "Apt, suite (optional)", { autoComplete: "address-line2" })}
        <div className="grid grid-cols-[1fr_5rem_7rem] gap-3">
          {field("city", "City", { required: true, autoComplete: "address-level2" })}
          {field("state", "State", { required: true, maxLength: 2, autoComplete: "address-level1", defaultValue: "UT" })}
          {field("zip", "ZIP", { required: true, inputMode: "numeric", autoComplete: "postal-code", maxLength: 10 })}
        </div>
        <p className="rounded-xl bg-lemon p-3 text-sm">Payments aren&rsquo;t connected yet. Placing this order creates a <strong>test order</strong>: nothing is charged and the phones stay available.</p>
        <SubmitButton className="tap w-full rounded-full bg-forest py-3 text-lg font-extrabold text-lime disabled:opacity-60">Place test order</SubmitButton>
      </form>
      <Link href={`${base}/cart`} className="tap mt-4 inline-flex items-center text-sm font-semibold text-forest underline">← Back to cart</Link>
    </div>
  );
}
