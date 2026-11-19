import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { isSameOrigin, json, newReference, newSecret, rateLimit, sha256 } from "@/lib/security";
import { NEW_VISIT_MINUTES, POLICY_VERSION, browserFamily, deviceType, effectiveConsent, redactPath, referrerHost, utmFrom } from "@/lib/telemetry";

export const dynamic = "force-dynamic";

const VID = "sb_vid";
const body = z.discriminatedUnion("type", [
  z.object({ type: z.literal("consent"), analytics: z.boolean(), messaging: z.boolean() }),
  z.object({ type: z.literal("view"), path: z.string().max(500), landing: z.string().max(1000).optional(), referrer: z.string().max(500).optional() }),
  z.object({ type: z.literal("step"), step: z.string().regex(/^[a-z]{2,20}$/) }),
  z.object({ type: z.literal("beat"), path: z.string().max(500).optional() }),
  z.object({ type: z.literal("dismiss"), id: z.string().uuid() }),
  z.object({ type: z.literal("reply"), body: z.string().trim().min(1).max(1000) }),
]);

type Session = { id: string; last_seen: Date; rt_topic: string };

/**
 * One endpoint for site-usage stats, presence heartbeats and the visitor side of chat.
 * Everyone is included by default (see the privacy policy); a visitor who turns both off in Privacy choices
 * has their session deleted and nothing more is stored. No fingerprinting: identity is a random httpOnly cookie.
 * Visitors who allow messages also get their doorbell channel name (rt) so a new message shows up
 * instantly instead of waiting for the next heartbeat.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json({ error: "Bad origin" }, 403);
  if (!(await rateLimit("t", req, 300, 600))) return json({ ok: false }, 429);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "bad request" }, 400);
  const b = parsed.data;
  const store = await cookies();
  const sql = db();
  const consent = b.type === "consent" ? { analytics: b.analytics, messaging: b.messaging } : effectiveConsent(store.get("sb_consent")?.value);

  if (b.type === "consent") {
    const vid = store.get(VID)?.value;
    const ref = vid ? (await sql<{ visitor_ref: string }[]>`select visitor_ref from app.visitor_sessions where token_hash = ${sha256(vid)}`)[0]?.visitor_ref : undefined;
    await sql`insert into app.consent_records (visitor_ref, analytics, messaging, policy_version) values (${ref ?? "anonymous"}, ${b.analytics}, ${b.messaging}, ${POLICY_VERSION})`;
    if (!b.analytics && !b.messaging) {
      // Withdrawal: forget the session (events and messages cascade) and drop the cookie.
      if (vid) await sql`delete from app.visitor_sessions where token_hash = ${sha256(vid)}`;
      store.delete(VID);
      return json({ ok: true });
    }
    if (vid) {
      await sql`update app.visitor_sessions set consent_analytics = ${b.analytics}, consent_messaging = ${b.messaging},
        current_path = case when ${b.analytics} then current_path else null end, current_step = case when ${b.analytics} then current_step else null end
        where token_hash = ${sha256(vid)}`;
      if (!b.analytics) await sql`delete from app.analytics_events where session_id = (select id from app.visitor_sessions where token_hash = ${sha256(vid)})`;
    }
    return json({ ok: true });
  }

  if (!consent.analytics && !consent.messaging) return json({ ok: true, messages: [] });

  // Find or create the pseudonymous session.
  let vid = store.get(VID)?.value;
  let [s] = vid && /^[A-Za-z0-9_-]{30,80}$/.test(vid)
    ? await sql<Session[]>`select id, last_seen, rt_topic from app.visitor_sessions where token_hash = ${sha256(vid)} and expires_at > now()`
    : [];
  const ua = req.headers.get("user-agent") ?? "";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  if (!s) {
    vid = newSecret();
    const landing = b.type === "view" ? b.landing ?? b.path : "/";
    [s] = await sql<Session[]>`
      insert into app.visitor_sessions (visitor_ref, token_hash, landing_path, referrer_host, utm, device_type, browser_family, consent_analytics, consent_messaging)
      values (${newReference("V")}, ${sha256(vid)},
        ${consent.analytics ? redactPath(landing) : null},
        ${consent.analytics && b.type === "view" ? referrerHost(b.referrer, host.split(":")[0]) : null},
        ${sql.json(consent.analytics ? utmFrom(landing) : {})},
        ${consent.analytics ? deviceType(ua) : null}, ${consent.analytics ? browserFamily(ua) : null},
        ${consent.analytics}, ${consent.messaging})
      returning id, last_seen, rt_topic`;
    store.set(VID, vid, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 180 * 86400 });
    // The privacy policy promises usage records are deleted 180 days after the first visit. A new visitor arriving
    // is a cheap moment to clear the expired ones (their events and messages go with them).
    await sql`delete from app.visitor_sessions where expires_at < now()`;
  } else {
    const newVisit = Date.now() - s.last_seen.getTime() > NEW_VISIT_MINUTES * 60_000;
    await sql`update app.visitor_sessions set last_seen = now(), consent_analytics = ${consent.analytics}, consent_messaging = ${consent.messaging},
      visit_count = visit_count + ${newVisit ? 1 : 0}, visit_started = case when ${newVisit} then now() else visit_started end
      where id = ${s.id}`;
  }

  if (consent.analytics) {
    if (b.type === "view") {
      const path = redactPath(b.path);
      if (path) {
        await sql`insert into app.analytics_events (session_id, type, path) values (${s.id}, 'page_view', ${path})`;
        await sql`update app.visitor_sessions set current_path = ${path} where id = ${s.id}`;
      }
    } else if (b.type === "step") {
      await sql`insert into app.analytics_events (session_id, type, step) values (${s.id}, 'wizard_step', ${b.step})`;
      await sql`update app.visitor_sessions set current_step = ${b.step} where id = ${s.id}`;
    } else if (b.type === "beat" && b.path) {
      const path = redactPath(b.path);
      if (path) await sql`update app.visitor_sessions set current_path = ${path} where id = ${s.id}`;
    }
  }

  if (!consent.messaging) return json({ ok: true, messages: [] });

  if (b.type === "dismiss") {
    await sql`update app.visitor_messages set dismissed_at = now() where id = ${b.id} and session_id = ${s.id}`;
  } else if (b.type === "reply") {
    await sql`insert into app.visitor_messages (session_id, direction, body) values (${s.id}, 'VISITOR_TO_ADMIN', ${b.body})`;
    // Preview never includes the text itself — a visitor might type contact details.
    await sql`insert into app.admin_notifications (type, ref_id, title, preview, urgent)
      select 'VISITOR_MESSAGE', ${s.id}, 'New chat reply', 'From visitor ' || visitor_ref, true from app.visitor_sessions where id = ${s.id}`;
  }
  const messages = await sql<{ id: string; body: string; created_at: Date }[]>`
    update app.visitor_messages set delivered_at = coalesce(delivered_at, now())
    where session_id = ${s.id} and direction = 'ADMIN_TO_VISITOR' and dismissed_at is null and created_at > now() - interval '1 day'
    returning id, body, created_at`;
  return json({
    ok: true,
    rt: s.rt_topic,
    messages: messages.sort((x, y) => x.created_at.getTime() - y.created_at.getTime()).map((m) => ({ id: m.id, body: m.body })),
  });
}
