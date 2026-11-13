"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { LogoIcon } from "./Logo";
import { GUIDES_CATEGORIES_URL, GUIDES_PATH, GUIDES_POSTS_URL, parseGuides, type Guide } from "@/lib/guides";

/** How long each guide stays up before the next slides in. */
export const GUIDE_INTERVAL_MS = 6000;

type Status = "idle" | "loading" | "ready" | "empty" | "error";

/**
 * "Fresh from the Guides": the latest posts from the WordPress blog, one at a time.
 *
 * - Loads only when the strip is about to scroll into view, straight from WordPress (same site, so no keys and
 *   no CORS), and WordPress only ever returns published posts.
 * - Moves on by itself every few seconds, but never while you're touching, hovering or focused on it, while it's
 *   off screen or the tab is hidden, or if your device asks for reduced motion (then it waits for the arrows).
 *   There's always a pause button.
 * - Slides are stacked in one grid cell, so the strip is as tall as its tallest guide and never jumps; they only
 *   fade and rise, never slide sideways, so nothing can stick out past the screen edge.
 */
export function GuidesStrip() {
  const [status, setStatus] = useState<Status>("idle");
  const [guides, setGuides] = useState<Guide[]>([]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false); // the visitor pressed pause (or asked for reduced motion)
  const [holding, setHolding] = useState(false); // hover, focus or touch inside the strip
  const [visible, setVisible] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const touchX = useRef<number | null>(null);

  // Load when the strip comes within ~a screen of view; keep track of whether it's on screen.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) setPaused(true);
    if (!("IntersectionObserver" in window)) { setVisible(true); setStatus((s) => (s === "idle" ? "loading" : s)); return; }
    const near = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setStatus((s) => (s === "idle" ? "loading" : s)); near.disconnect(); } }, { rootMargin: "600px 0px" });
    const onScreen = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.4 });
    near.observe(el);
    onScreen.observe(el);
    return () => { near.disconnect(); onScreen.disconnect(); };
  }, []);

  useEffect(() => {
    if (status !== "loading") return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 8000);
    const get = (url: string) => fetch(url, { signal: ctrl.signal, headers: { accept: "application/json" } }).then((r) => (r.ok ? r.json() : null));
    Promise.all([get(GUIDES_POSTS_URL), get(GUIDES_CATEGORIES_URL).catch(() => null)])
      .then(([posts, cats]) => {
        if (posts === null) { setStatus("error"); return; }
        const list = parseGuides(posts, cats, window.location.origin);
        setGuides(list);
        setStatus(list.length ? "ready" : "empty");
      })
      .catch(() => setStatus("error"))
      .finally(() => window.clearTimeout(timer));
    return () => { window.clearTimeout(timer); ctrl.abort(); };
  }, [status]);

  const count = guides.length;
  const go = useCallback((step: number) => setIndex((i) => (count ? (i + step + count) % count : 0)), [count]);
  const playing = status === "ready" && count > 1 && !paused && !holding && visible;

  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => { if (!document.hidden) go(1); }, GUIDE_INTERVAL_MS);
    return () => window.clearInterval(t);
  }, [playing, go]);

  return (
    <section ref={rootRef} id="guides" className="mx-auto max-w-6xl px-4 py-16" aria-labelledby="guides-h">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-lemon py-1 pl-1 pr-3 text-sm font-bold text-forest">
            <LogoIcon className="h-6 w-6" /> Selling Tech Guides
          </p>
          <h2 id="guides-h" className="mt-3 text-3xl font-extrabold tracking-tight text-forest sm:text-4xl">Fresh from the Guides</h2>
        </div>
        <a href={GUIDES_PATH} className="tap inline-flex items-center font-bold text-forest underline underline-offset-4">See all guides</a>
      </div>

      <div
        className="mt-6 rounded-[var(--radius-card)] border-2 border-forest/10 bg-white p-6 md:p-8"
        role="region"
        aria-roledescription="carousel"
        aria-label="Latest guides"
        onMouseEnter={() => setHolding(true)}
        onMouseLeave={() => setHolding(false)}
        onFocus={() => setHolding(true)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setHolding(false); }}
        onTouchStart={(e) => { setHolding(true); touchX.current = e.touches[0]?.clientX ?? null; }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          const end = e.changedTouches[0]?.clientX;
          touchX.current = null;
          if (start !== null && end !== undefined && Math.abs(end - start) > 50) go(end < start ? 1 : -1);
          window.setTimeout(() => setHolding(false), 1500);
        }}
      >
        {status === "ready" ? (
          <>
            {/* aria-live off while it moves by itself, so screen readers aren't interrupted every few seconds */}
            <div className="guide-stage" aria-live={playing ? "off" : "polite"}>
              {guides.map((g, i) => (
                <article
                  key={g.id}
                  className="guide-slide"
                  data-active={i === index ? "" : undefined}
                  aria-roledescription="slide"
                  aria-label={`${i + 1} of ${count}`}
                  aria-hidden={i !== index}
                  inert={i !== index}
                >
                  {g.category && <p className="text-xs font-bold uppercase tracking-wide text-stone">{g.category}</p>}
                  <h3 className="mt-1 line-clamp-2 text-2xl font-extrabold tracking-tight text-forest">{g.title}</h3>
                  {g.teaser && <p className="mt-2 line-clamp-3 text-ink/75">{g.teaser}</p>}
                  <a href={g.href} className="tap mt-3 inline-flex items-center font-bold text-forest underline underline-offset-4">
                    Read the guide<span aria-hidden="true">&nbsp;&rarr;</span>
                  </a>
                </article>
              ))}
            </div>
            {count > 1 && (
              <div className="mt-5 flex items-center justify-between gap-3 border-t border-forest/10 pt-4">
                <p className="text-sm font-semibold tabular-nums text-stone" aria-live="polite">{index + 1} / {count}</p>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => go(-1)} aria-label="Previous guide" className="tap inline-flex items-center justify-center rounded-full border-2 border-forest/20 text-xl font-bold text-forest hover:bg-mist">&lsaquo;</button>
                  <button type="button" onClick={() => setPaused((p) => !p)} aria-pressed={paused} aria-label={paused ? "Play guides" : "Pause guides"} className="tap inline-flex items-center justify-center rounded-full border-2 border-forest/20 px-3 text-sm font-bold text-forest hover:bg-mist">
                    {paused ? "Play" : "Pause"}
                  </button>
                  <button type="button" onClick={() => go(1)} aria-label="Next guide" className="tap inline-flex items-center justify-center rounded-full border-2 border-forest/20 text-xl font-bold text-forest hover:bg-mist">&rsaquo;</button>
                </div>
              </div>
            )}
          </>
        ) : status === "empty" || status === "error" ? (
          <div className="guide-fallback">
            <p className="text-lg font-bold text-forest">{status === "empty" ? "New guides are on the way." : "The guides didn’t load just now."}</p>
            <p className="mt-1 text-ink/75">Straight answers on selling, fixing and valuing your phone.</p>
            <a href={GUIDES_PATH} className="tap mt-3 inline-flex items-center font-bold text-forest underline underline-offset-4">Browse the Selling Tech Guides</a>
          </div>
        ) : (
          <div className="guide-fallback" aria-hidden="true">
            <div className="h-3 w-28 rounded-full bg-mist" />
            <div className="mt-3 h-6 w-4/5 rounded-full bg-mist" />
            <div className="mt-3 h-4 w-full rounded-full bg-mist" />
            <div className="mt-2 h-4 w-2/3 rounded-full bg-mist" />
          </div>
        )}
      </div>
    </section>
  );
}
