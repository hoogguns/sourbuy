"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDoorbell } from "@/lib/doorbell";

type Me = { signedIn: boolean; isAdmin?: boolean; adminMode?: boolean; alerts?: number; rt?: string };

/**
 * Header account link. In admin mode it also shows the urgent-notification badge: instant through the
 * realtime doorbell, with slow polling as a safety net in case the websocket drops.
 */
export function AccountMenu() {
  const [me, setMe] = useState<Me | null>(null);
  const pathname = usePathname();
  const liveRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/me", { cache: "no-store" });
      setMe(await r.json());
    } catch {
      /* offline: keep the last state */
    }
  }, []);

  const live = useDoorbell(me?.adminMode ? me.rt : null, load);
  liveRef.current = live;

  useEffect(() => { load(); }, [pathname, load]);

  useEffect(() => {
    if (!me?.adminMode) return;
    let timer: number | undefined;
    const tick = () => {
      timer = window.setTimeout(async () => { if (!document.hidden) await load(); tick(); }, liveRef.current ? 120_000 : document.hidden ? 60_000 : 20_000);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [me?.adminMode, load]);

  if (!me) return <span className="inline-block w-11" aria-hidden />;
  if (!me.signedIn)
    return <Link href="/login" className="tap inline-flex items-center px-2 text-sm font-semibold text-forest hover:underline">Sign in</Link>;

  return (
    <span className="flex items-center gap-1">
      {me.adminMode && (
        <Link href="/admin" className="tap relative inline-flex items-center rounded-full border-2 border-forest px-3 text-sm font-bold text-forest">
          Admin
          {!!me.alerts && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-sour px-1 text-[11px] font-extrabold text-white">
              <span className="absolute inset-0 rounded-full bg-sour opacity-70 motion-safe:animate-ping" aria-hidden />
              <span className="relative">{me.alerts > 99 ? "99+" : me.alerts}</span>
              <span className="sr-only"> unread alerts</span>
            </span>
          )}
        </Link>
      )}
      <Link href="/account" className="tap inline-flex items-center px-2 text-sm font-semibold text-forest hover:underline">Account</Link>
    </span>
  );
}
