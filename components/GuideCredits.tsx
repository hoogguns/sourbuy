"use client";
import "./guide-credits.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { GUIDES_CATEGORIES_URL, GUIDES_PATH } from "@/lib/guides";
import { CREDITS_MIN, CREDITS_POSTS_URL, TILTS, parseCredits, placementFor, showCreditsOn, shuffled, type Credit } from "@/lib/guide-credits";

/**
 * "From the Guides": the recent Selling Tech Guides drifting up a small dark panel like end credits, small enough
 * that people lean in to read them. Hover or focus pauses it; there's a pause button; reduced motion gets a still
 * list. Clicking one sends a star at the screen that carries you to the guide.
 *
 *   footer — beside the logo in the site footer (not on home, quote, tracking or admin pages)
 *   gutter — long pages on wide screens: fixed in the empty margin, side and height picked per page
 *   break  — long pages on phones and tablets: a dark "Go on, squint." band partway down
 *
 * All three share one request to WordPress, made only when one of them is about to be seen.
 */
type Variant = "footer" | "gutter" | "break";

let feed: Promise<Credit[]> | null = null;
function loadCredits(): Promise<Credit[]> {
  if (!feed) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 8000);
    const get = (url: string) => fetch(url, { signal: ctrl.signal, headers: { accept: "application/json" } }).then((r) => (r.ok ? r.json() : null));
    feed = Promise.all([get(CREDITS_POSTS_URL), get(GUIDES_CATEGORIES_URL).catch(() => null)])
      .then(([posts, cats]) => parseCredits(posts, cats, window.location.origin))
      .catch(() => [])
      .finally(() => window.clearTimeout(timer));
  }
  return feed;
}

const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** The star: hits the screen where you clicked, flares, then grows until the screen is dark; then we go. */
function starTo(href: string, x: number, y: number) {
  const made: HTMLElement[] = [];
  const add = (cls: string, vars: Record<string, string> = {}) => {
    const d = document.createElement("div");
    d.className = cls;
    d.setAttribute("aria-hidden", "true");
    d.style.setProperty("--x", `${x}px`);
    d.style.setProperty("--y", `${y}px`);
    for (const [k, v] of Object.entries(vars)) d.style.setProperty(k, v);
    document.body.appendChild(d);
    made.push(d);
  };
  add("sb-star-veil");
  add("sb-star-ring");
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const r = 46 + (i % 3) * 14;
    add("sb-spark", { "--dx": `${Math.cos(a) * r}px`, "--dy": `${Math.sin(a) * r}px` });
  }
  add("sb-flare");
  add("sb-star");
  // The guide page (WordPress theme) plays the second half: a dark star shrinking away.
  try { sessionStorage.setItem("sb:star", String(Date.now())); } catch { /* private mode: just no second half */ }
  // Coming back with the Back button (page restored from memory) shouldn't find the screen still dark.
  window.addEventListener("pageshow", () => made.forEach((el) => el.remove()), { once: true });
  window.setTimeout(() => window.location.assign(href), 800);
}

const prefetched = new Set<string>();
function prefetch(href: string) {
  if (prefetched.has(href)) return;
  prefetched.add(href);
  const l = document.createElement("link");
  l.rel = "prefetch";
  l.href = href;
  document.head.appendChild(l);
}

export function GuideCredits({ variant, place }: { variant: Variant; place?: string }) {
  const path = usePathname() ?? "/";
  const where = useMemo(() => placementFor(place ?? path), [place, path]);
  const [credits, setCredits] = useState<Credit[] | null>(null);
  const [seed, setSeed] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [away, setAway] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const enabled = variant !== "footer" || showCreditsOn(path);

  // Load when about to be seen (the gutter is always "seen", so it waits for the page to settle instead).
  useEffect(() => {
    if (!enabled) return;
    setSeed(Math.random());
    let live = true;
    const go = () => loadCredits().then((c) => { if (live) setCredits(c); });
    const el = rootRef.current;
    if (variant === "gutter" || !el || !("IntersectionObserver" in window)) {
      const t = window.setTimeout(go, variant === "gutter" ? 1200 : 0);
      return () => { live = false; window.clearTimeout(t); };
    }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); go(); } }, { rootMargin: "800px 0px" });
    io.observe(el);
    return () => { live = false; io.disconnect(); };
  }, [enabled, variant]);

  // The margin roll steps aside when the footer (and its own roll) comes into view: never two at once.
  useEffect(() => {
    if (variant !== "gutter" || !("IntersectionObserver" in window)) return;
    const footer = document.querySelector("footer");
    if (!footer) return;
    const io = new IntersectionObserver(([e]) => setAway(e.isIntersecting));
    io.observe(footer);
    return () => io.disconnect();
  }, [variant]);

  const onClick = useCallback((e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-star]");
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || reducedMotion()) return;
    e.preventDefault();
    const r = a.getBoundingClientRect();
    starTo(a.href, e.clientX || r.left + r.width / 2, e.clientY || r.top + r.height / 2);
  }, []);
  const onWarm = useCallback((e: React.SyntheticEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-star]");
    if (a) prefetch(a.href);
  }, []);

  if (!enabled) return null;
  const ready = credits !== null && seed !== null && credits.length >= CREDITS_MIN;
  const failed = credits !== null && credits.length < CREDITS_MIN;
  const list = ready ? shuffled(credits, seed) : [];
  const dur = Math.max(list.length, 2) * 11;

  const roll = (
    <aside
      ref={variant === "break" ? undefined : (rootRef as React.Ref<HTMLElement>)}
      className={`sbc ${variant === "footer" ? "sbc-foot" : variant === "gutter" ? "sbc-gutter" : ""}`}
      data-side={where.side}
      data-spot={where.spot}
      data-paused={paused ? "true" : undefined}
      data-away={variant === "gutter" && away ? "true" : undefined}
      aria-label={variant === "break" ? undefined : "Recent Selling Tech Guides"}
      onClick={onClick}
      onPointerOver={onWarm}
      onFocus={onWarm}
    >
      <div className="sbc-head">
        <span className="sbc-label">From the Guides</span>
        {ready && (
          <button type="button" className="sbc-pause" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play the guides" : "Pause the guides"} aria-pressed={paused}>
            {paused ? (
              <svg viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M2 1.2v7.6L8.8 5z" /></svg>
            ) : (
              <svg viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><rect x="1.5" y="1" width="2.4" height="8" rx=".6" /><rect x="6.1" y="1" width="2.4" height="8" rx=".6" /></svg>
            )}
          </button>
        )}
      </div>
      <div className="sbc-window">
        {ready ? (
          <ul className="sbc-track" style={{ "--dur": `${dur}s`, "--start": `-${((seed ?? 0) * dur).toFixed(1)}s` } as React.CSSProperties}>
            {[0, 1].map((copy) =>
              list.map((c, i) => (
                <li key={`${copy}-${c.id}`} className="sbc-card" aria-hidden={copy === 1 ? true : undefined}>
                  <a
                    href={c.href}
                    data-star=""
                    tabIndex={copy === 1 ? -1 : undefined}
                    style={{ "--tilt": `${TILTS[i % TILTS.length]}deg`, "--under": `${(i % 2 ? -1 : 1) * (3 + (i % 3))}deg` } as React.CSSProperties}
                  >
                    <span className="sbc-paper">
                      <span className="sbc-frame">
                        {c.date && <span className="sbc-date">{c.date}</span>}
                        <span className="sbc-title">{c.title}</span>
                        {(c.lead || c.mark) && (
                          <span className="sbc-ex">{c.lead}{c.mark && <mark>{c.mark}</mark>}{c.rest}</span>
                        )}
                      </span>
                      {c.category && <span className="sbc-cap">— {c.category} —</span>}
                    </span>
                  </a>
                </li>
              )),
            )}
          </ul>
        ) : (
          <div className="sbc-blank" aria-hidden="true"><span /><span /></div>
        )}
      </div>
    </aside>
  );

  if (variant === "break") {
    return (
      <section ref={rootRef} className="sbc-break" data-side={where.side} aria-label="Recent Selling Tech Guides">
        {!failed && roll}
        <div className="sbc-break-copy">
          <p className="sbc-break-kicker">Selling Tech Guides</p>
          <p className="sbc-break-title">Go on, squint.</p>
          <p className="sbc-break-text">Short reads on getting more for your phone. Tap one that catches your eye.</p>
          {/* WordPress lives beside this app, so a plain link (next/link would treat it as one of our pages). */}
          <a className="sbc-break-link" href={GUIDES_PATH} data-star="" onClick={onClick}>All guides</a>
        </div>
      </section>
    );
  }
  // Footer and margin rolls only show up once there's something to roll.
  // (A 1px marker meanwhile, so the footer one can tell when it's about to be seen.)
  return ready ? roll : <span ref={rootRef as React.Ref<HTMLSpanElement>} aria-hidden="true" className="block h-px w-px" />;
}
