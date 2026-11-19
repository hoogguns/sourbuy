"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { actorOf, requireAdmin } from "@/lib/auth";
import { PayoutError, checkPayout, payBuyback, recordManualPayout } from "@/lib/payments/payouts";

function back(path: string, kind: "ok" | "err", msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
}
const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string).trim() : "");
const refOk = (s: string) => /^[A-Z0-9-]{4,40}$/.test(s);

/** Shared shape: run it, then come back to the order page with the outcome. Redirects happen outside the try. */
async function run(form: FormData, fn: (ref: string, actor: string) => Promise<string>, needsConfirm = true): Promise<never> {
  const v = await requireAdmin();
  const ref = str(form, "ref");
  const ret = `/admin/orders/buyback/${encodeURIComponent(ref)}`;
  if (!refOk(ref)) back("/admin/orders", "err", "Unknown order.");
  if (needsConfirm && form.get("confirm") !== "on") back(ret, "err", "Tick the box to confirm first.");
  let msg: string;
  try {
    msg = await fn(ref, actorOf(v));
  } catch (e) {
    if (e instanceof PayoutError) back(ret, "err", e.message);
    throw e;
  }
  revalidatePath("/admin", "layout");
  back(ret, "ok", msg);
}

/** Send the seller their money through PayPal (to their PayPal or Venmo). */
export async function payBuybackAction(form: FormData) {
  await run(form, payBuyback);
}

/** Ask PayPal where a payout is now (the webhook does this by itself; this is for the impatient). */
export async function checkPayoutAction(form: FormData) {
  await run(form, (ref) => checkPayout(ref), false);
}

/** Record a payment made outside PayPal (cash at a drop-off, Zelle from your bank). */
export async function recordManualPayoutAction(form: FormData) {
  const how = str(form, "how");
  const reference = str(form, "reference").slice(0, 200);
  await run(form, (ref, actor) => recordManualPayout(ref, how, reference, actor));
}
