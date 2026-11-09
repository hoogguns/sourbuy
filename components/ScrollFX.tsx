"use client";
import { useEffect } from "react";

/**
 * Reveal-on-scroll for anything marked data-reveal: it fades and rises into place the first time it comes on screen.
 *
 * Content is never hidden unless this has run. Until then (no JavaScript, slow hydration, a search engine's
 * snapshot) everything is simply visible. On mount it first marks whatever is already on screen as shown, in the
 * same tick, and only then switches the effect on, so nothing you can already see blinks out and back in.
 * The CSS skips the effect entirely for people who've asked their device for reduced motion.
 */
export function ScrollFX() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    const show = (el: HTMLElement) => el.setAttribute("data-shown", "");
    if (!("IntersectionObserver" in window)) { els.forEach(show); return; }

    const vh = window.innerHeight;
    const pending = els.filter((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < vh && r.bottom > 0) { show(el); return false; }
      return true;
    });
    document.documentElement.setAttribute("data-fx", "on");

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          show(e.target as HTMLElement);
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    pending.forEach((el) => io.observe(el));
    return () => { io.disconnect(); document.documentElement.removeAttribute("data-fx"); };
  }, []);
  return null;
}
