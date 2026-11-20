"use server";
import { redirect } from "next/navigation";
import { actorOf, audit, requireAdmin } from "@/lib/auth";
import { db, transaction } from "@/lib/db";
import { shipAddressSchema } from "@/lib/validation";
import { ShippingError, cancelLabel, createBuybackLabel } from "@/lib/shipping/labels";

function back(path: string, kind: "ok" | "err", msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
}
const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string).trim() : "");
const uuid = (s: string) => /^[0-9a-f-]{36}$/.test(s);
const addressFrom = (f: FormData) => ({ street1: str(f, "street1"), street2: str(f, "street2"), city: str(f, "city"), state: str(f, "state"), zip: str(f, "zip") });

async function saveSettingRow(actor: string, key: string, value: unknown) {
  await transaction(async (tx) => {
    const [before] = await tx<{ value: unknown }[]>`select value from app.settings where key = ${key}`;
    await tx`insert into app.settings (key, value, updated_at) values (${key}, ${tx.json(value as never)}, now())
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
    await audit(tx, actor, "SETTING_SAVED", "settings", key, before?.value ?? null, value);
  });
}

/** Where buyback phones are mailed to, the box size, and whether labels are made automatically. */
export async function saveShippingSettings(form: FormData) {
  const v = await requireAdmin();
  const ret = "/admin/shipping";
  const name = str(form, "name").slice(0, 80);
  const a = shipAddressSchema.safeParse(addressFrom(form));
  if (name.length < 2) back(ret, "err", "Add the name that goes on the label (yours or Sour Buy).");
  if (!a.success) back(ret, "err", a.error.issues[0]?.message ?? "Check the address.");
  const phone = str(form, "phone");
  if (phone && !/^[0-9+()\-.\s]{7,20}$/.test(phone)) back(ret, "err", "That phone number doesn't look right.");
  const email = str(form, "email").slice(0, 120);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) back(ret, "err", "That email doesn't look right.");
  const num = (k: string, min: number, max: number) => {
    const n = Number(str(form, k));
    if (!Number.isFinite(n) || n < min || n > max) back(ret, "err", `Box ${k} must be between ${min} and ${max}.`);
    return Math.round(n * 10) / 10;
  };
  const parcel = { length: num("length", 1, 30), width: num("width", 1, 30), height: num("height", 0.5, 30), weight: num("weight", 0.1, 10) };
  const actor = actorOf(v);
  await saveSettingRow(actor, "receiving_address", {
    name, company: str(form, "company").slice(0, 80) || undefined, ...a.data, street2: a.data.street2 || undefined, phone: phone || undefined, email: email || undefined,
  });
  await saveSettingRow(actor, "shipping_parcel", parcel);
  await saveSettingRow(actor, "auto_labels", form.get("auto") === "on");
  back(ret, "ok", "Saved.");
}

/** Make (or remake) the prepaid label for one buyback, optionally fixing the customer's address first. */
export async function makeBuybackLabel(form: FormData) {
  const v = await requireAdmin();
  const ref = str(form, "ref");
  const ret = `/admin/orders/buyback/${encodeURIComponent(ref)}`;
  const [t] = await db()<{ id: string; ship_from: Record<string, string> | null; name: string | null }[]>`
    select t.id, t.ship_from, c.name from app.transactions t join app.customers c on c.id = t.customer_id where t.txn_ref = ${ref}`;
  if (!t) back("/admin/orders", "err", "Unknown order.");
  if (str(form, "street1")) {
    const a = shipAddressSchema.safeParse(addressFrom(form));
    if (!a.success) back(ret, "err", a.error.issues[0]?.message ?? "Check the address.");
    const updated = { name: str(form, "shipName") || t.ship_from?.name || t.name || "", ...a.data };
    await db()`update app.transactions set ship_from = ${db().json(updated as never)} where id = ${t.id}`;
    await audit(db(), actorOf(v), "SHIP_FROM_UPDATED", "transactions", t.id, t.ship_from, updated);
  }
  try {
    const { label } = await createBuybackLabel(t.id, actorOf(v));
    back(ret, "ok", `Label made (${label.service ?? "USPS"}, tracking ${label.tracking_number}). The customer's tracking page shows it now.`);
  } catch (e) {
    if (e instanceof ShippingError) back(ret, "err", e.message);
    throw e;
  }
}

export async function cancelBuybackLabel(form: FormData) {
  const v = await requireAdmin();
  const id = str(form, "labelId");
  const ret = `/admin/orders/buyback/${encodeURIComponent(str(form, "ref"))}`;
  if (!uuid(id)) back(ret, "err", "Unknown label.");
  try {
    back(ret, "ok", await cancelLabel(id, actorOf(v)));
  } catch (e) {
    if (e instanceof ShippingError) back(ret, "err", e.message);
    throw e;
  }
}
