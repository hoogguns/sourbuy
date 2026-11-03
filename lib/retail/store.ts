import "server-only";
import { cookies } from "next/headers";
import { db } from "../db";
import { newSecret, sha256 } from "../security";

export const CART_COOKIE = "sb_cart";

export interface StoreItem {
  id: string;
  stock_ref: string;
  model: string;
  gb: number;
  color: string | null;
  condition: string;
  battery_health: number | null;
  lock_status: string;
  carrier: string | null;
  price_cents: number;
  status: string;
}

/**
 * Items customers may see: LISTED and with a resolvable price
 * (per-phone override → list price for its condition → list price for any condition).
 * Mirrors lib/retail/pricing.ts resolveItemPrice.
 */
export async function storeItems(filter: { ref?: string; ids?: string[] } = {}): Promise<StoreItem[]> {
  const sql = db();
  const rows = await sql<(StoreItem & { price_cents: number | null })[]>`
    select i.id, i.stock_ref, m.name model, s.capacity_gb gb, c.name color, i.condition, i.battery_health, i.lock_status, i.carrier, i.status,
      coalesce(i.price_override_cents,
        (select rp.price_cents from app.retail_prices rp where rp.model_id = i.model_id and rp.storage_id = i.storage_id and rp.condition = i.condition),
        (select rp.price_cents from app.retail_prices rp where rp.model_id = i.model_id and rp.storage_id = i.storage_id and rp.condition is null)) price_cents
    from app.inventory_items i
    join app.device_models m on m.id = i.model_id join app.model_storage s on s.id = i.storage_id left join app.model_colors c on c.id = i.color_id
    where i.status = 'LISTED'
      and (${filter.ref ?? null}::text is null or i.stock_ref = ${filter.ref ?? null})
      and (${filter.ids ? true : false} = false or i.id = any(${filter.ids ?? []}::uuid[]))
    order by m.release_date desc nulls last, m.name, s.capacity_gb, price_cents`;
  return rows.filter((r): r is StoreItem => r.price_cents !== null);
}

/** The visitor's cart id, if they have one. Pass create=true only from a server action (it sets a cookie). */
export async function cartId(create = false): Promise<string | null> {
  const store = await cookies();
  const tok = store.get(CART_COOKIE)?.value;
  if (tok && /^[A-Za-z0-9_-]{30,80}$/.test(tok)) {
    const [c] = await db()<{ id: string }[]>`select id from app.carts where token_hash = ${sha256(tok)} and expires_at > now()`;
    if (c) return c.id;
  }
  if (!create) return null;
  const fresh = newSecret();
  const [c] = await db()<{ id: string }[]>`insert into app.carts (token_hash) values (${sha256(fresh)}) returning id`;
  store.set(CART_COOKIE, fresh, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 14 * 86400 });
  return c.id;
}

export async function cartContents(id: string | null): Promise<{ items: StoreItem[]; unavailable: number }> {
  if (!id) return { items: [], unavailable: 0 };
  const ids = (await db()<{ inventory_item_id: string }[]>`select inventory_item_id from app.cart_items where cart_id = ${id} order by added_at`).map((r) => r.inventory_item_id);
  if (!ids.length) return { items: [], unavailable: 0 };
  const items = await storeItems({ ids });
  return { items, unavailable: ids.length - items.length };
}

export const conditionBlurb: Record<string, string> = {
  EXCELLENT: "Looks close to new.",
  GREAT: "Light, normal signs of use.",
  GOOD: "Visible scratches or scuffs. Works perfectly.",
  FAIR: "Heavier wear or small dings. Works perfectly.",
};
