"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Me = { signedIn: boolean; isAdmin?: boolean; adminMode?: boolean; alerts?: number };

/** Header account link. In admin mode it also shows the urgent-notification badge, polled every 20s. */
export function AccountMenu() {
  const [me, setMe] = useState<Me | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    let stop = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const r = await fetch("/api/me", { cache: "no-store" });
        const d: Me = await r.json();
        if (stop) return;
        setMe(d);
        if (d.adminMode) timer = window.setTimeout(load, document.hidden ? 60_000 : 20_000);
      } catch {
        /* offline: keep the last state */
      }
    };
    load();
    return () => { stop = true; window.clearTimeout(timer); };
  }, [pathname]);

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
