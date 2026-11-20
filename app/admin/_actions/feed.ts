"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { actorOf, audit, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

/** Keep a quote out of "Fresh offers" on the home page (or let it back in). For test quotes and removal requests. */
export async function setQuoteInFeed(form: FormData) {
  const v = await requireAdmin();
  const id = String(form.get("id") ?? "");
  const hide = form.get("hide") === "1";
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/admin/quotes?err=" + encodeURIComponent("Unknown quote."));
  await db()`update app.quotes set hide_from_feed = ${hide} where id = ${id}`;
  await audit(db(), actorOf(v), hide ? "QUOTE_HIDDEN_FROM_FEED" : "QUOTE_SHOWN_IN_FEED", "quotes", id);
  revalidatePath("/admin", "layout");
  redirect(`/admin/quotes/${id}?ok=${encodeURIComponent(hide ? "Hidden from Fresh offers." : "It can show in Fresh offers again.")}`);
}
