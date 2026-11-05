"use client";
import { useEffect, useRef, useState } from "react";
import { authConfigured } from "./supabase/env";
import { supabaseBrowser } from "./supabase/client";

/**
 * Listen on a Supabase Realtime "doorbell" channel. The database rings it (see app.ring in migration
 * 0005) with an empty payload; we react by refetching through our own authenticated API.
 * So the channel can be public: it carries no data, and its name is a random 128-bit string that
 * only the server hands out. Returns true while connected, so callers can poll less often.
 */
export function useDoorbell(topic: string | null | undefined, onRing: () => void): boolean {
  const ring = useRef(onRing);
  ring.current = onRing;
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!topic || !authConfigured()) return;
    const sb = supabaseBrowser();
    let timer: number | undefined;
    const channel = sb
      .channel(topic, { config: { private: false } })
      .on("broadcast", { event: "ping" }, () => {
        // Several writes in a row ring several times; answer once.
        window.clearTimeout(timer);
        timer = window.setTimeout(() => ring.current(), 250);
      })
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    return () => {
      window.clearTimeout(timer);
      setLive(false);
      sb.removeChannel(channel);
    };
  }, [topic]);

  return live;
}
