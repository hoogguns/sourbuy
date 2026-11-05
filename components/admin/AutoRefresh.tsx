"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useDoorbell } from "@/lib/doorbell";

/**
 * Re-renders the server page instantly when the realtime doorbell rings (new alert, challenge, chat
 * reply, order), and on a timer for things that don't ring — like visitors' heartbeats.
 * Skips refreshes while you're typing so a reply box never gets wiped.
 */
export function AutoRefresh({ seconds = 10 }: { seconds?: number }) {
  const router = useRouter();
  const [topic, setTopic] = useState<string | null>(null);
  const typing = () => document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement;

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" }).then((r) => r.json()).then((d) => setTopic(d.rt ?? null)).catch(() => {});
  }, []);
  const live = useDoorbell(topic, () => { if (!typing()) router.refresh(); });

  useEffect(() => {
    const t = window.setInterval(() => { if (!document.hidden && !typing()) router.refresh(); }, seconds * 1000);
    return () => window.clearInterval(t);
  }, [router, seconds]);
  return <span className="text-xs text-stone">{live ? `Live · also refreshes every ${seconds}s` : `Updates every ${seconds}s`}</span>;
}
