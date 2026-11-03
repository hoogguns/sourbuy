"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Pristine phone → glass cracks once, ~5s in or on first scroll (whichever
 * comes first). Cracks live in a separate "glass" layer above a fully lit
 * display, so the screen visibly keeps working. Each crack path uses
 * pathLength=1, which lets one CSS dash animation draw every line regardless
 * of its real length. Replays are suppressed for the rest of the session.
 */
const IMPACT = { x: 212, y: 430 };
const CRACKS: { d: string; delay: number }[] = [
  { d: "M212 430 L238 402 L251 371 L276 352 L296 330", delay: 0 },
  { d: "M212 430 L247 437 L268 452 L298 449", delay: 20 },
  { d: "M212 430 L226 468 L221 503 L240 541 L236 612", delay: 30 },
  { d: "M212 430 L196 462 L170 489 L158 531 L120 566 L92 616", delay: 10 },
  { d: "M212 430 L178 431 L142 418 L101 425 L60 404 L4 410", delay: 40 },
  { d: "M212 430 L194 398 L190 352 L162 318 L150 262 L118 214", delay: 15 },
  { d: "M212 430 L216 392 L231 351 L224 300 L246 248 L240 190", delay: 50 },
  { d: "M190 352 L214 330 L224 300", delay: 160 },
  { d: "M142 418 L131 386 L98 372", delay: 180 },
  { d: "M170 489 L192 512 L221 503", delay: 170 },
  { d: "M247 437 L250 470 L226 468", delay: 140 },
  { d: "M101 425 L92 460 L60 474", delay: 200 },
  { d: "M200 418 L224 416 L232 434 L220 448 L201 446 L194 431 Z", delay: 60 },
  { d: "M186 400 L232 392 L254 424 L246 456 L210 470 L178 452 L174 420 Z", delay: 110 },
];

export function HeroPhone() {
  const [state, setState] = useState<"pristine" | "cracking" | "cracked">("pristine");
  const done = useRef(false);

  useEffect(() => {
    let seen = false;
    try { seen = sessionStorage.getItem("sb-cracked") === "1"; } catch {}
    if (seen) { setState("cracked"); return; }
    let timer = 0;
    const cleanup = () => { window.clearTimeout(timer); window.removeEventListener("scroll", onScroll); };
    const crack = () => {
      if (done.current) return;
      done.current = true;
      setState("cracking");
      try { sessionStorage.setItem("sb-cracked", "1"); } catch {}
      cleanup();
    };
    const onScroll = () => { if (window.scrollY > 60) crack(); };
    timer = window.setTimeout(crack, 5000);
    window.addEventListener("scroll", onScroll, { passive: true });
    return cleanup;
  }, []);

  const cls = state === "cracking" ? "is-cracked" : state === "cracked" ? "is-instant" : "";

  return (
    <figure className={`relative mx-auto w-full max-w-[280px] ${cls}`}>
      <svg viewBox="0 0 300 620" className="h-auto w-full drop-shadow-[0_30px_40px_rgba(23,59,48,0.28)]" role="img"
        aria-label={state === "pristine" ? "An iPhone with a pristine screen" : "The same iPhone with cracked glass — the display still works perfectly"}>
        <defs>
          <linearGradient id="frame" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#d9d6cf" /><stop offset=".45" stopColor="#8f8c86" /><stop offset="1" stopColor="#cfccc5" />
          </linearGradient>
          <linearGradient id="wall" x1="0" x2=".6" y1="0" y2="1">
            <stop offset="0" stopColor="#c6f36b" /><stop offset=".55" stopColor="#4f8d5d" /><stop offset="1" stopColor="#173b30" />
          </linearGradient>
          <linearGradient id="sheen" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".18" /><stop offset=".4" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="flash" cx={IMPACT.x} cy={IMPACT.y} r="120" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#fff" stopOpacity=".9" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <clipPath id="screen"><rect x="16" y="16" width="268" height="588" rx="40" /></clipPath>
        </defs>
        <g className="phone-body">
          <rect x="2" y="2" width="296" height="616" rx="52" fill="url(#frame)" />
          <rect x="8" y="8" width="284" height="604" rx="47" fill="#0d0f0e" />
          <g clipPath="url(#screen)">
            {/* The display — stays lit and readable after the crack */}
            <rect x="16" y="16" width="268" height="588" fill="url(#wall)" />
            <circle cx="236" cy="110" r="90" fill="#fff3bd" opacity=".22" />
            <text x="150" y="150" textAnchor="middle" fill="#fafaf5" fontSize="17" fontWeight="600" opacity=".9">Tuesday, November 3</text>
            <text x="150" y="222" textAnchor="middle" fill="#fafaf5" fontSize="78" fontWeight="700" letterSpacing="-2">9:41</text>
            <rect x="40" y="262" width="104" height="70" rx="20" fill="#fafaf5" opacity=".2" />
            <rect x="156" y="262" width="104" height="70" rx="20" fill="#fafaf5" opacity=".2" />
            <text x="92" y="304" textAnchor="middle" fill="#fafaf5" fontSize="15" fontWeight="700">100%</text>
            <text x="208" y="304" textAnchor="middle" fill="#fafaf5" fontSize="15" fontWeight="700">72°</text>
            <rect x="104" y="574" width="92" height="5" rx="2.5" fill="#fafaf5" opacity=".8" />
            {/* The glass — the only layer that breaks */}
            <rect x="16" y="16" width="268" height="588" fill="url(#sheen)" />
            <rect className="impact-flash" x="16" y="16" width="268" height="588" fill="url(#flash)" />
            <g className="crack" fill="none" strokeLinecap="round" strokeLinejoin="round">
              {CRACKS.map((c, i) => (
                <path key={`s${i}`} d={c.d} pathLength={1} stroke="#000" strokeOpacity=".35" strokeWidth="2.6" style={{ "--d": `${c.delay}ms` } as React.CSSProperties} />
              ))}
              {CRACKS.map((c, i) => (
                <path key={`l${i}`} d={c.d} pathLength={1} stroke="#fff" strokeOpacity=".9" strokeWidth="1.1" style={{ "--d": `${c.delay}ms` } as React.CSSProperties} />
              ))}
            </g>
          </g>
          <rect x="112" y="28" width="76" height="22" rx="11" fill="#000" />
        </g>
      </svg>
      <figcaption className="reveal mt-4 text-center text-lg font-bold text-forest" aria-live="polite">
        {state === "pristine" ? " " : "Oops. Still worth more than you think."}
      </figcaption>
    </figure>
  );
}
