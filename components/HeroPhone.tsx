"use client";
import { useEffect, useRef, useState } from "react";
import { PhoneArt } from "./PhoneArt";

/** How long the whole phone has to be on screen before the glass cracks: long enough to see it pristine first. */
export const CRACK_DWELL_MS = 1200;

/**
 * Pristine phone → the glass cracks once, after the WHOLE phone has been on screen for a moment. The hero is
 * laid out so the phone is fully visible on landing at every screen size, so most visitors see it happen
 * without scrolling; anyone who lands lower sees it when they scroll back to it.
 *
 * An IntersectionObserver does the watching (no scroll listeners), and it's told "1.0 means fully visible".
 * Replays are suppressed for the rest of the session.
 */
export function HeroPhone() {
  const [state, setState] = useState<"pristine" | "cracking" | "cracked">("pristine");
  const phoneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let seen = false;
    try { seen = sessionStorage.getItem("sb-cracked") === "1"; } catch {}
    if (seen) { setState("cracked"); return; }

    let timer = 0;
    let done = false;
    const crack = () => {
      if (done) return;
      done = true;
      setState("cracking");
      try { sessionStorage.setItem("sb-cracked", "1"); } catch {}
      io?.disconnect();
    };
    const el = phoneRef.current;
    const io = el && "IntersectionObserver" in window
      ? new IntersectionObserver(
          ([entry]) => {
            window.clearTimeout(timer);
            // 0.97 rather than 1: sub-pixel rounding can keep a fully visible phone at 0.999.
            if (entry.intersectionRatio >= 0.97) timer = window.setTimeout(crack, CRACK_DWELL_MS);
          },
          { threshold: [0, 0.5, 0.97, 1] },
        )
      : null;
    if (io && el) io.observe(el);
    else timer = window.setTimeout(crack, 2500); // very old browsers: just crack after a moment

    return () => { window.clearTimeout(timer); io?.disconnect(); };
  }, []);

  const cls = state === "cracking" ? "is-cracked" : state === "cracked" ? "is-instant" : "";

  return (
    <figure className={`hero-phone relative mx-auto flex flex-col items-center ${cls}`} data-state={state}>
      <div ref={phoneRef} className="hero-phone-art">
        <PhoneArt
          className="h-full w-auto drop-shadow-[0_30px_40px_rgba(23,59,48,0.28)]"
          label={state === "pristine" ? "An iPhone with a pristine screen" : "The same iPhone with cracked glass. The display still works perfectly."}
        />
      </div>
      <figcaption className="reveal mt-3 min-h-[1.75rem] text-center text-base font-bold text-forest sm:text-lg" aria-live="polite">
        {state === "pristine" ? "" : "Oops. Still worth more than you think."}
      </figcaption>
    </figure>
  );
}
