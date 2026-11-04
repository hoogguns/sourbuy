"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_MODE_COOKIE, audit, getViewer } from "@/lib/auth";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/security";

export async function setAdminMode(on: boolean) {
  const v = await getViewer();
  if (!v.userId || !v.isAdmin) throw new Error("Not authorized");
  if (on && !v.aal2) redirect("/account/mfa");
  (await cookies()).set(ADMIN_MODE_COOKIE, on ? "1" : "0", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  await audit(db(), `admin:${v.userId}`, on ? "ADMIN_MODE_ON" : "ADMIN_MODE_OFF", "session", null);
  redirect(on ? "/admin" : "/account");
}

/** Attach an anonymous quote to the signed-in customer. Needs the secret link token, not just the quote number. */
export async function saveQuoteToAccount(token: string) {
  const v = await getViewer();
  if (!v.userId) redirect(`/login?next=${encodeURIComponent(`/quote/${token}`)}`);
  if (typeof token !== "string" || token.length < 20 || token.length > 80) throw new Error("Bad token");
  await db()`update app.quotes set user_id = ${v.userId} where access_token_hash = ${sha256(token)} and user_id is null`;
  redirect(`/quote/${token}?saved=1`);
}
