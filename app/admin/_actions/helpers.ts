"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { actorOf, audit, requireAdmin } from "@/lib/auth";
import { transaction } from "@/lib/db";
import { getSetting } from "@/lib/data";
import { HELPER_COOKIE, checkHelperKey, helperSecret, mintHelperKey, type HelperKeyRecord } from "@/lib/helper-key";

const PAGE = "/admin/helpers";
const DEVICE_DAYS = 180;
const ASSISTANT_DAYS = [1, 7, 30, 90];

function back(kind: "ok" | "err", msg: string): never {
  redirect(`${PAGE}?${kind}=${encodeURIComponent(msg)}`);
}
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};

/** The key list lives in app.settings (no table needed). Keys that ended over 90 days ago are dropped. */
async function load(): Promise<HelperKeyRecord[]> {
  const list = (await getSetting<HelperKeyRecord[] | null>("helper_keys", [])) ?? [];
  const cutoff = Date.now() - 90 * 86_400_000;
  return list.filter((r) => new Date(r.revokedAt ?? r.expiresAt).getTime() > cutoff);
}

async function save(records: HelperKeyRecord[], actor: string, action: string, id: string, after: unknown) {
  await transaction(async (tx) => {
    await tx`insert into app.settings (key, value) values ('helper_keys', ${tx.json(records as never)})
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
    // The audit log gets the label and id, never the key.
    await audit(tx, actor, action, "helper_keys", id, null, after);
  });
}

async function setCookie(key: string, expiresAt: Date) {
  (await cookies()).set(HELPER_COOKIE, key, {
    httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production",
    maxAge: Math.max(60, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
  });
}

export async function createHelperKey(form: FormData) {
  const v = await requireAdmin();
  const secret = helperSecret();
  if (!secret) back("err", "Helper keys are switched off until HELPER_KEY_SECRET is set on the server (see the steps on this page).");
  const kind = str(form, "kind") === "device" ? "device" : "assistant";
  const label = str(form, "label").slice(0, 60) || (kind === "device" ? "My device" : "");
  if (!label) back("err", "Give the key a name you'll recognise, like “Claude, November”.");
  const days = kind === "device" ? DEVICE_DAYS : Number(str(form, "days"));
  if (!ASSISTANT_DAYS.includes(days) && kind === "assistant") back("err", "Pick how long the key should last.");

  const { key, id, expiresAt } = mintHelperKey(secret, days);
  const records = await load();
  const record: HelperKeyRecord = { id, label, kind, createdAt: new Date().toISOString(), expiresAt: expiresAt.toISOString(), revokedAt: null };
  await save([...records, record], actorOf(v), "HELPER_KEY_CREATED", id, { label, kind, expiresAt: record.expiresAt });
  if (kind === "device") {
    await setCookie(key, expiresAt);
    back("ok", "This device is exempt. It skips the anti-scraping limits even when you're signed out.");
  }
  back("ok", `Key for “${label}” is ready. Open it under Active keys to copy it.`);
}

export async function revokeHelperKey(form: FormData) {
  const v = await requireAdmin();
  const id = str(form, "id");
  const records = await load();
  const hit = records.find((r) => r.id === id);
  if (!hit) back("err", "That key wasn't found.");
  hit!.revokedAt = new Date().toISOString();
  await save(records, actorOf(v), "HELPER_KEY_REVOKED", id, { label: hit!.label });
  // Revoking the key this browser is using also forgets it here.
  const jar = await cookies();
  if (checkHelperKey(jar.get(HELPER_COOKIE)?.value, helperSecret())?.id === id) jar.delete(HELPER_COOKIE);
  back("ok", `“${hit!.label}” is switched off. It can't make quotes any more.`);
}

export async function forgetThisDevice() {
  await requireAdmin();
  (await cookies()).delete(HELPER_COOKIE);
  back("ok", "This browser no longer skips the limits. (Its key still works elsewhere until you revoke it.)");
}
