import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { LIVE_SECONDS } from "@/lib/telemetry";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { Card, Flash, PageTitle, Pager, SubmitButton, Table, Td, inputCls } from "@/components/admin/ui";
import { sendVisitorMessage } from "../_actions/visitors";

const PER = 50;
const ago = (d: Date) => {
  const s = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};

export default async function VisitorsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; page?: string; q?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = (sp.q ?? "").trim();
  const sql = db();
  const live = await sql<{ id: string; visitor_ref: string; current_path: string | null; current_step: string | null; visit_started: Date; last_seen: Date; consent_messaging: boolean; consent_analytics: boolean; device_type: string | null; unread: number }[]>`
    select s.id, s.visitor_ref, s.current_path, s.current_step, s.visit_started, s.last_seen, s.consent_messaging, s.consent_analytics, s.device_type,
      (select count(*)::int from app.visitor_messages m where m.session_id = s.id and m.direction = 'VISITOR_TO_ADMIN' and m.created_at > now() - interval '1 day') unread
    from app.visitor_sessions s where s.last_seen > now() - make_interval(secs => ${LIVE_SECONDS}) order by s.visit_started`;
  const history = await sql<{ id: string; visitor_ref: string; first_seen: Date; last_seen: Date; visit_count: number; landing_path: string | null; referrer_host: string | null; device_type: string | null; browser_family: string | null; consent_analytics: boolean; consent_messaging: boolean; pages: number; quoted: boolean }[]>`
    select s.id, s.visitor_ref, s.first_seen, s.last_seen, s.visit_count, s.landing_path, s.referrer_host, s.device_type, s.browser_family,
      s.consent_analytics, s.consent_messaging,
      (select count(*)::int from app.analytics_events e where e.session_id = s.id and e.type = 'page_view') pages,
      exists (select 1 from app.analytics_events e where e.session_id = s.id and e.type = 'wizard_step' and e.step = 'review') quoted
    from app.visitor_sessions s
    where ${q} = '' or s.visitor_ref ilike ${"%" + q + "%"} or s.landing_path ilike ${"%" + q + "%"} or s.referrer_host ilike ${"%" + q + "%"}
    order by s.last_seen desc limit ${PER + 1} offset ${(page - 1) * PER}`;

  return (
    <div className="space-y-6">
      <PageTitle sub="Everyone browsing appears here unless they turned it off in Privacy choices. They're anonymous references, not identified people.">Visitors</PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      <Card title={<span className="flex flex-wrap items-center gap-3"><span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-lime-deep ring-4 ring-lime/50" aria-hidden />On the site now: {live.length}</span><AutoRefresh /></span>}>
        {live.length === 0 ? <p className="text-stone">Nobody on the site right now.</p> : (
          <Table head={["Visitor", "Page", "Quote step", "Here for", "Last ping", "Message"]}>
            {live.map((s) => (
              <tr key={s.id}>
                <Td><Link className="font-bold underline" href={`/admin/visitors/${s.id}`}>{s.visitor_ref}</Link><span className="block text-xs text-stone">{s.device_type}</span>{s.unread > 0 && <span className="block text-xs font-bold text-sour">replied</span>}</Td>
                <Td className="break-all">{s.consent_analytics ? s.current_path : <span className="text-stone">not shared</span>}</Td>
                <Td>{s.current_step ?? "—"}</Td>
                <Td>{ago(s.visit_started)}</Td>
                <Td>{ago(s.last_seen)} ago</Td>
                <Td>
                  {s.consent_messaging ? (
                    <form action={sendVisitorMessage} className="flex min-w-[16rem] gap-2">
                      <input type="hidden" name="sessionId" value={s.id} />
                      <input type="hidden" name="return" value="/admin/visitors" />
                      <input name="body" maxLength={500} required placeholder="Say hi…" className={inputCls} aria-label={`Message ${s.visitor_ref}`} />
                      <SubmitButton>Send</SubmitButton>
                    </form>
                  ) : <span className="text-xs text-stone">messages off</span>}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Card title="History">
        <form action="/admin/visitors" className="mb-4 flex gap-2">
          <input name="q" defaultValue={q} placeholder="Visitor ref, landing page, referrer" className={`${inputCls} max-w-sm`} aria-label="Search visitors" />
          <button className="tap rounded-full border-2 border-forest px-4 font-bold text-forest">Search</button>
        </form>
        <Table head={["Visitor", "Last seen", "Visits", "Pages", "Landed on", "From", "Device", "Got a quote"]}>
          {history.slice(0, PER).map((s) => (
            <tr key={s.id}>
              <Td><Link className="font-bold underline" href={`/admin/visitors/${s.id}`}>{s.visitor_ref}</Link></Td>
              <Td>{s.last_seen.toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "short", timeStyle: "short" })}</Td>
              <Td>{s.visit_count}</Td>
              <Td>{s.consent_analytics ? s.pages : "—"}</Td>
              <Td className="break-all">{s.landing_path ?? "—"}</Td>
              <Td>{s.referrer_host ?? "direct"}</Td>
              <Td>{[s.device_type, s.browser_family].filter(Boolean).join(" · ") || "—"}</Td>
              <Td>{s.quoted ? "yes" : ""}</Td>
            </tr>
          ))}
        </Table>
        <Pager base={`/admin/visitors${q ? `?q=${encodeURIComponent(q)}` : ""}`} page={page} more={history.length > PER} />
      </Card>
    </div>
  );
}
