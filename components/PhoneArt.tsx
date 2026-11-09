import { useId } from "react";

/**
 * The phone drawing used by the hero and the cracked-glass story. Three layers, so each can move on its own:
 *   display — the lit screen, which keeps working after the crack;
 *   dead    — a dark overlay the story uses for "other buyers see a dead screen";
 *   glass   — the cover glass with the cracks, which the story can lift off the display.
 * Each crack path uses pathLength=1, which lets one CSS dash animation draw every line regardless
 * of its real length. Gradient and clip ids are prefixed per instance, so two phones on a page never clash.
 */
export const IMPACT = { x: 212, y: 430 };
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

export function PhoneArt({ className = "", label, hidden = false }: { className?: string; label?: string; hidden?: boolean }) {
  const p = useId().replace(/[^a-zA-Z0-9]/g, "");
  const url = (name: string) => `url(#${p}${name})`;
  return (
    <svg viewBox="0 0 300 620" className={className} role={hidden ? undefined : "img"} aria-label={hidden ? undefined : label} aria-hidden={hidden || undefined} focusable="false">
      <defs>
        <linearGradient id={`${p}frame`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#d9d6cf" /><stop offset=".45" stopColor="#8f8c86" /><stop offset="1" stopColor="#cfccc5" />
        </linearGradient>
        <linearGradient id={`${p}wall`} x1="0" x2=".6" y1="0" y2="1">
          <stop offset="0" stopColor="#c6f36b" /><stop offset=".55" stopColor="#4f8d5d" /><stop offset="1" stopColor="#173b30" />
        </linearGradient>
        <linearGradient id={`${p}sheen`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".18" /><stop offset=".4" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${p}flash`} cx={IMPACT.x} cy={IMPACT.y} r="120" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity=".9" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${p}screen`}><rect x="16" y="16" width="268" height="588" rx="40" /></clipPath>
      </defs>
      <g className="phone-body">
        <rect x="2" y="2" width="296" height="616" rx="52" fill={url("frame")} />
        <rect x="8" y="8" width="284" height="604" rx="47" fill="#0d0f0e" />
        <g clipPath={url("screen")}>
          {/* The display: stays lit and readable after the crack */}
          <g className="phone-display">
            <rect x="16" y="16" width="268" height="588" fill={url("wall")} />
            <circle cx="236" cy="110" r="90" fill="#fff3bd" opacity=".22" />
            <text x="150" y="150" textAnchor="middle" fill="#fafaf5" fontSize="17" fontWeight="600" opacity=".9">Tuesday, November 3</text>
            <text x="150" y="222" textAnchor="middle" fill="#fafaf5" fontSize="78" fontWeight="700" letterSpacing="-2">9:41</text>
            <rect x="40" y="262" width="104" height="70" rx="20" fill="#fafaf5" opacity=".2" />
            <rect x="156" y="262" width="104" height="70" rx="20" fill="#fafaf5" opacity=".2" />
            <text x="92" y="304" textAnchor="middle" fill="#fafaf5" fontSize="15" fontWeight="700">100%</text>
            <text x="208" y="304" textAnchor="middle" fill="#fafaf5" fontSize="15" fontWeight="700">72°</text>
            <rect x="104" y="574" width="92" height="5" rx="2.5" fill="#fafaf5" opacity=".8" />
          </g>
          <rect className="phone-dead" x="16" y="16" width="268" height="588" fill="#0d0f0e" />
        </g>
        {/* The glass: the only layer that breaks. Its own clip, so the whole sheet can slide off the display. */}
        <g className="phone-glass">
          <g clipPath={url("screen")}>
            <rect x="16" y="16" width="268" height="588" fill={url("sheen")} />
            <rect className="impact-flash" x="16" y="16" width="268" height="588" fill={url("flash")} />
            <g className="crack" fill="none" strokeLinecap="round" strokeLinejoin="round">
              {CRACKS.map((c, i) => (
                <path key={`s${i}`} d={c.d} pathLength={1} stroke="#000" strokeOpacity=".35" strokeWidth="2.6" style={{ "--d": `${c.delay}ms` } as React.CSSProperties} />
              ))}
              {CRACKS.map((c, i) => (
                <path key={`l${i}`} d={c.d} pathLength={1} stroke="#fff" strokeOpacity=".9" strokeWidth="1.1" style={{ "--d": `${c.delay}ms` } as React.CSSProperties} />
              ))}
            </g>
          </g>
          <rect className="phone-glass-edge" x="16" y="16" width="268" height="588" rx="40" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2" />
        </g>
        <rect x="112" y="28" width="76" height="22" rx="11" fill="#000" />
      </g>
    </svg>
  );
}
