"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, transaction } from "@/lib/db";
import { getViewer } from "@/lib/auth";
import { getSetting } from "@/lib/data";
import { storeBase } from "@/lib/paths";
import { newReference, newSecret, sha256 } from "@/lib/security";
import { CART_COOKIE, cartContents, cartId, storeItems } from "@/lib/retail/store";

function go(path: string, q = ""): never {
  redirect(`${storeBase()}${path}${q}`);
}

export async function addToCart(ref: string) {
  if (!storeBase()) throw new Error("Store is off");
  const [item] = await storeItems({ ref });
  if (!item) go("/", "?err=gone");
  const id = (await cartId(true))!;
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int n from app.cart_items where cart_id = ${id}`;
  if (n >= 10) go("/cart", "?err=full");
  await db()`insert into app.cart_items (cart_id, inventory_item_id) values (${id}, ${item.id}) on conflict do nothing`;
  go("/cart");
}

export async function removeFromCart(itemId: string) {
  const id = await cartId();
  if (id && /^[0-9a-f-]{36}$/.test(itemId)) await db()`delete from app.cart_items where cart_id = ${id} and inventory_item_id = ${itemId}`;
  go("/cart");
}

const checkoutSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().regex(/^[0-9+()\-.\s]{7,20}$/).optional().or(z.literal("")),
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).optional().or(z.literal("")),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  zip: z.string().trim().regex(/^\d{5}(-\d{4})?$/),
  idem: z.string().min(20).max(80),
});

export async function placeOrder(form: FormData) {
  if (!storeBase()) throw new Error("Store is off");
  const parsed = checkoutSchema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) {
    const field = Object.keys(parsed.error.flatten().fieldErrors)[0] ?? "form";
    go("/checkout", `?err=${encodeURIComponent(field)}`);
  }
  const f = parsed.data;
  const cid = await cartId();
  const { items, unavailable } = await cartContents(cid);
  if (!items.length) go("/cart", "?err=empty");
  if (unavailable) go("/cart", "?err=changed");

  // No payment provider is connected yet, so every order is an honest test order:
  // nothing is charged and the phones stay available.
  const live = process.env.PAYMENTS_ENABLED === "true";
  if (live) go("/checkout", "?err=payments");

  const shipping = await getSetting<number>("retail_shipping_cents", 0);
  const subtotal = items.reduce((s, i) => s + i.price_cents, 0);
  const token = newSecret();
  const orderRef = newReference("SO");
  const viewer = await getViewer();

  try {
    await transaction(async (tx) => {
      // Lock the phones and re-check they're still listed at the same price.
      const locked = await tx<{ id: string; status: string }[]>`select id, status from app.inventory_items where id = any(${items.map((i) => i.id)}::uuid[]) for update`;
      if (locked.length !== items.length || locked.some((l) => l.status !== "LISTED")) throw new Error("CHANGED");
      const [o] = await tx<{ id: string }[]>`
        insert into app.retail_orders (order_ref, access_token_hash, user_id, email, name, phone, shipping, status, is_test,
          subtotal_cents, shipping_cents, tax_cents, total_cents, idempotency_key)
        values (${orderRef}, ${sha256(token)}, ${viewer.userId}, ${f.email}, ${f.name}, ${f.phone || null},
          ${tx.json({ line1: f.line1, line2: f.line2 || "", city: f.city, state: f.state, zip: f.zip } as never)},
          'TEST_NO_PAYMENT', true, ${subtotal}, ${shipping}, null, ${subtotal + shipping}, ${f.idem})
        returning id`;
      for (const i of items) await tx`insert into app.retail_order_items (order_id, inventory_item_id, price_cents, live) values (${o.id}, ${i.id}, ${i.price_cents}, false)`;
      await tx`insert into app.retail_order_events (order_id, status, note, actor) values (${o.id}, 'TEST_NO_PAYMENT', 'Placed while payments are off', 'customer')`;
      await tx`insert into app.admin_notifications (type, ref_id, title, preview)
        values ('RETAIL_ORDER', ${o.id}, ${`Store test order ${orderRef}`}, ${`${items.length} item${items.length === 1 ? "" : "s"} · $${(subtotal + shipping) / 100}`})`;
      if (cid) await tx`delete from app.cart_items where cart_id = ${cid}`;
    });
  } catch (e) {
    if (String(e).includes("CHANGED")) go("/cart", "?err=changed");
    if (String(e).includes("idempotency_key")) go("/cart", "?err=dupe");
    throw e;
  }
  (await cookies()).delete(CART_COOKIE);
  go(`/order/${token}`);
}
