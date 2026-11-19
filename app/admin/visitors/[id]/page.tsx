import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { LIVE_SECONDS } from "@/lib/telemetry";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { Card, Flash, PageTitle, SubmitButton, Table, Td, inputCls } from "@/components/admin/ui";
import { sendVisitorMessage } from "../../_actions/visitors";

export default async function VisitorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sql = db();
  const [s] = await sql<{ id: string; visitor_ref: string; first_seen: Date; last_seen: Date; visit_count: number; landing_path: string | null; referrer_host: string | null; utm: Record<string, string>; device_type: string | null; browser_family: string | null; consent_analytics: boolean; consent_messaging: boolean; live: boolean }[]>`
    select *, last_seen > now() - make_interval(secs => ${LIVE_SECONDS}) live from app.visitor_sessions where id = ${id}`;
  if (!s) notFound();
  await sql`update app.admin_notifications set acknowledged_at = coalesce(acknowledged_at, now()), read_at = coalesce(read_at, now()) where type = 'VISITOR_MESSAGE' and ref_id = ${id}`;
  const events = await sql<{ type: string; path: string | null; step: string | null; at: Date }[]>`
    select type, path, step, at from app.analytics_events where session_id = ${id} order by at desc limit 300`;
  const thread = await sql<{ id: string; direction: string; body: string; delivered_at: Date | null; dismissed_at: Date | null; created_at: Date }[]>`
    select id, direction, body, delivered_at, dismissed_at, created_at from app.visitor_messages where session_id = ${id} order by created_at`;
  const t = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "short", timeStyle: "medium" });

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle sub={`First seen ${t(s.first_seen)} · ${s.visit_count} visit${s.visit_count === 1 ? "" : "s"} · ${[s.device_type, s.browser_family].filter(Boolean).join(" · ")}`}>
        <span className="inline-flex items-center gap-3">{s.visitor_ref} {s.live && <span className="inline-flex items-center gap-1 text-base text-forest"><span className="h-3 w-3 rounded-full bg-lime-deep" aria-hidden /> online</span>}</span>
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      <Card title={<span className="flex items-center gap-3">Chat <AutoRefresh seconds={8} /></span>}>
        {thread.length === 0 && <p className="text-stone">No messages yet.</p>}
        <ul className="space-y-2">
          {thread.map((m) => (
            <li key={m.id} className={`max-w-[85%] rounded-2xl px-4 py-2 ${m.direction === "ADMIN_TO_VISITOR" ? "ml-auto bg-forest text-cream" : "bg-mist"}`}>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
              <p className={`mt-1 text-xs ${m.direction === "ADMIN_TO_VISITOR" ? "text-cream/70" : "text-stone"}`}>
                {t(m.created_at)}{m.direction === "ADMIN_TO_VISITOR" && ` · ${m.dismissed_at ? "closed by visitor" : m.delivered_at ? "delivered" : "waiting"}`}
              </p>
            </li>
          ))}
        </ul>
        {s.consent_messaging ? (
          <form action={sendVisitorMessage} className="mt-4 flex gap-2">
            <input type="hidden" name="sessionId" value={s.id} />
            <input type="hidden" name="return" value={`/admin/visitors/${s.id}`} />
            <input name="body" maxLength={500} required placeholder={s.live ? "Type a message" : "They're offline — messages only reach live visitors"} disabled={!s.live} className={inputCls} aria-label="Message" />
            <SubmitButton>Send</SubmitButton>
          </form>
        ) : <p className="mt-3 text-sm text-stone">This visitor turned messages off in Privacy choices.</p>}
      </Card>
      <Card title="Where they went">
        <p className="mb-3 text-sm text-stone">Landed on {s.landing_path ?? "—"} from {s.referrer_host ?? "direct / unknown"}{Object.keys(s.utm ?? {}).length ? ` · ${Object.entries(s.utm).map(([k, v]) => `${k.replace("utm_", "")}=${v}`).join(", ")}` : ""}</p>
        {s.consent_analytics ? (
          <Table head={["When", "What"]}>
            {events.map((e, i) => <tr key={i}><Td className="whitespace-nowrap">{t(e.at)}</Td><Td className="break-all">{e.type === "page_view" ? e.path : `Quote step: ${e.step}`}</Td></tr>)}
          </Table>
        ) : <p className="text-stone">This visitor turned usage stats off.</p>}
      </Card>
    </div>
  );
}
