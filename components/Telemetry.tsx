"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { LogoIcon } from "./Logo";
import { useDoorbell } from "@/lib/doorbell";
import { DEFAULT_CONSENT, parseConsent, type Consent } from "@/lib/telemetry";

type Msg = { id: string; body: string };

/** The visitor's own choice, if they've made one in Privacy choices. */
const readChoice = (): Consent | null => parseConsent(/(?:^|; )sb_consent=([^;]*)/.exec(document.cookie)?.[1]);
const writeChoice = (c: Consent) => {
  document.cookie = `sb_consent=a${c.analytics ? 1 : 0}m${c.messaging ? 1 : 0}; Max-Age=${180 * 86400}; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
};
const send = (body: object) =>
  fetch("/api/t", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

/** Opens the Privacy choices panel from anywhere (the footer link, the privacy policy). */
export const PRIVACY_EVENT = "sb:privacy";
export function PrivacyChoicesButton({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(PRIVACY_EVENT))}>
      Privacy choices
    </button>
  );
}

/**
 * Page views, presence heartbeat and the floating message bubble.
 * Everyone is included by default, as the privacy policy says; Privacy choices (footer) turns either part off.
 * Turning both off deletes the visitor's session on the server, and nothing more is sent.
 */
export function Telemetry() {
  const pathname = usePathname();
  // undefined until mounted (the cookie can only be read in the browser), then the visitor's choice or the default.
  const [consent, setConsent] = useState<Consent | undefined>(undefined);
  const [panel, setPanel] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [rt, setRt] = useState<string | null>(null);
  const seen = useRef(new Set<string>());
  const hidden = pathname.startsWith("/admin");

  useEffect(() => setConsent(readChoice() ?? DEFAULT_CONSENT), []);
  useEffect(() => {
    const open = () => setPanel(true);
    window.addEventListener(PRIVACY_EVENT, open);
    return () => window.removeEventListener(PRIVACY_EVENT, open);
  }, []);

  const ingest = useCallback((d: { messages?: Msg[]; rt?: string } | null) => {
    if (d?.rt) setRt(d.rt);
    if (!d?.messages) return;
    const fresh = d.messages.filter((m) => !seen.current.has(m.id));
    fresh.forEach((m) => seen.current.add(m.id));
    if (fresh.length) setMsgs((prev) => [...prev, ...fresh]);
  }, []);

  // A message from Brandon rings this visitor's doorbell; fetch it right away instead of at the next heartbeat.
  useDoorbell(consent?.messaging && !hidden ? rt : null, () => { send({ type: "beat", path: location.pathname }).then(ingest); });

  // Page views (paths only — the server also strips secret link tokens).
  useEffect(() => {
    if (!consent || hidden || (!consent.analytics && !consent.messaging)) return;
    send({ type: "view", path: pathname, landing: location.pathname + location.search, referrer: document.referrer || undefined }).then(ingest);
  }, [pathname, consent, hidden, ingest]);

  // Quote-wizard steps, announced by the wizard as a DOM event.
  useEffect(() => {
    if (!consent?.analytics) return;
    const on = (e: Event) => send({ type: "step", step: (e as CustomEvent<string>).detail }).then(ingest);
    window.addEventListener("sb:step", on);
    return () => window.removeEventListener("sb:step", on);
  }, [consent, ingest]);

  // Presence heartbeat: every 15s while visible, so "online now" goes stale within a minute of leaving.
  useEffect(() => {
    if (!consent || hidden || (!consent.analytics && !consent.messaging)) return;
    const beat = () => { if (!document.hidden) send({ type: "beat", path: location.pathname }).then(ingest); };
    const t = window.setInterval(beat, 15_000);
    document.addEventListener("visibilitychange", beat);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", beat); };
  }, [consent, hidden, ingest]);

  const choose = (c: Consent) => {
    writeChoice(c);
    setConsent(c);
    setPanel(false);
    if (!c.messaging) { setRt(null); setMsgs([]); }
    send({ type: "consent", ...c });
  };

  if (consent === undefined) return null;

  return (
    <>
      {panel && <PrivacyPanel consent={consent} onSave={choose} onClose={() => setPanel(false)} />}
      {!hidden && consent.messaging && msgs.length > 0 && (
        <Bubble key={msgs[0].id} msg={msgs[0]} onDone={(id) => { setMsgs((m) => m.filter((x) => x.id !== id)); send({ type: "dismiss", id }); }} />
      )}
    </>
  );
}

function PrivacyPanel({ consent, onSave, onClose }: { consent: Consent; onSave: (c: Consent) => void; onClose: () => void }) {
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <div role="dialog" aria-modal="false" aria-labelledby="privacy-title" className="safe-bottom fixed inset-x-0 bottom-0 z-40 px-3"
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <form
        className="mx-auto max-w-xl rounded-[var(--radius-card)] border border-forest/15 bg-white p-4 shadow-2xl shadow-forest/20"
        onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); onSave({ analytics: f.get("a") === "on", messaging: f.get("m") === "on" }); }}
      >
        <p id="privacy-title" className="font-bold text-forest">Privacy choices</p>
        <p className="mt-1 text-sm text-ink/75">
          We count which pages and quote steps people reach so we can fix what isn&rsquo;t working, and a real person can say hi while
          you&rsquo;re here. It stays with Sour Buy and is never sold. <a href="/privacy" className="font-semibold underline">Privacy policy</a>
        </p>
        <div className="mt-3 space-y-2">
          <label className="flex items-center gap-2 text-sm"><input ref={first} type="checkbox" name="a" defaultChecked={consent.analytics} className="h-5 w-5" /> Usage stats (pages visited, quote steps reached)</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="m" defaultChecked={consent.messaging} className="h-5 w-5" /> Let a real person message me while I&rsquo;m on the site</label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="tap rounded-full bg-forest px-4 font-bold text-lime">Save choices</button>
          <button type="button" onClick={onClose} className="tap px-2 text-sm font-semibold text-forest underline">Close</button>
        </div>
      </form>
    </div>
  );
}

function Bubble({ msg, onDone }: { msg: Msg; onDone: (id: string) => void }) {
  const [popping, setPopping] = useState(false);
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const close = () => { setPopping(true); window.setTimeout(() => onDone(msg.id), 220); };

  return (
    <aside role="status" aria-live="polite" aria-label="Message from Sour Buy"
      onKeyDown={(e) => { if (e.key === "Escape") close(); }}
      className={`sb-bubble group fixed right-3 z-40 w-[min(22rem,calc(100vw-1.5rem))] ${popping ? "sb-pop" : ""}`}
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 6.5rem)" }}>
      <style>{`
        @keyframes sbfloat { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-6px) } }
        @keyframes sbpop { 0% { transform: scale(1); opacity: 1 } 40% { transform: scale(1.08) } 100% { transform: scale(0.2); opacity: 0 } }
        @media (prefers-reduced-motion: no-preference) {
          .sb-bubble { animation: sbfloat 5s ease-in-out infinite; }
          .sb-bubble:hover, .sb-bubble:focus-within { animation-play-state: paused; }
          .sb-bubble.sb-pop { animation: sbpop 0.22s ease-in forwards; }
        }
      `}</style>
      <div className="relative rounded-[var(--radius-card)] border-2 border-forest bg-white p-4 pr-12 shadow-2xl shadow-forest/25">
        <button onClick={close} aria-label="Close message" className="tap absolute right-1 top-1 flex items-center justify-center rounded-full text-2xl leading-none text-forest">×</button>
        <div className="flex items-start gap-3">
          <LogoIcon className="h-8 w-8 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-stone">Brandon at Sour Buy</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-ink">{msg.body}</p>
          </div>
        </div>
        {sent ? (
          <p className="mt-3 text-sm text-forest">Sent. If we don&rsquo;t answer here in a few minutes, we&rsquo;re away — <a href="/contact" className="font-bold underline">leave a message</a> and we&rsquo;ll get back to you.</p>
        ) : replying ? (
          <form className="mt-3" onSubmit={async (e) => { e.preventDefault(); if (!text.trim()) return; await send({ type: "reply", body: text.trim() }); setSent(true); }}>
            <label htmlFor={`r-${msg.id}`} className="sr-only">Your reply</label>
            <textarea id={`r-${msg.id}`} value={text} onChange={(e) => setText(e.target.value.slice(0, 1000))} rows={2} autoFocus
              className="w-full rounded-xl border-2 border-forest/20 px-3 py-2 outline-none focus:border-forest" />
            <button className="tap mt-2 rounded-full bg-forest px-4 font-bold text-lime">Send</button>
          </form>
        ) : (
          <button onClick={() => setReplying(true)} className="tap mt-3 rounded-full border-2 border-forest px-4 text-sm font-bold text-forest">Reply</button>
        )}
      </div>
    </aside>
  );
}
