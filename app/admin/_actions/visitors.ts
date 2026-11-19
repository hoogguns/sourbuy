"use server";
import { redirect } from "next/navigation";
import { actorOf, audit, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { LIVE_SECONDS } from "@/lib/telemetry";

function back(path: string, kind: "ok" | "err", msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
}

/** Message one live visitor who hasn't turned messages off. Typed by you; nothing is sent automatically. */
export async function sendVisitorMessage(form: FormData) {
  const v = await requireAdmin();
  const id = String(form.get("sessionId") ?? "");
  const body = String(form.get("body") ?? "").trim();
  const ret = String(form.get("return") ?? "").startsWith("/admin/") ? String(form.get("return")) : "/admin/visitors";
  if (!/^[0-9a-f-]{36}$/.test(id)) back(ret, "err", "Unknown visitor.");
  if (!body || body.length > 500) back(ret, "err", "Write a message (up to 500 characters).");
  const [s] = await db()<{ ok: boolean; live: boolean }[]>`
    select consent_messaging ok, last_seen > now() - make_interval(secs => ${LIVE_SECONDS * 1.5}) live from app.visitor_sessions where id = ${id}`;
  if (!s?.ok) back(ret, "err", "That visitor turned messages off in Privacy choices.");
  if (!s.live) back(ret, "err", "They've left the site, so the message wouldn't reach them.");
  // The insert rings the visitor's realtime doorbell (trigger in migration 0005).
  await db()`insert into app.visitor_messages (session_id, direction, body, sent_by) values (${id}, 'ADMIN_TO_VISITOR', ${body}, ${v.userId})`;
  await audit(db(), actorOf(v), "VISITOR_MESSAGE_SENT", "visitor_sessions", id);
  back(ret, "ok", "Sent — it pops up on their screen right away (within 15 seconds if their connection is slow).");
}
