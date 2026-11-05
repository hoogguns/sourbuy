"use client";
import type { RegionId } from "@/lib/damage";

/**
 * An original front-and-back phone drawing whose parts are tappable. It's a picture, so every region
 * is ALSO reachable from the labelled chips the wizard shows next to it — the SVG is for eyes and
 * thumbs, the chips are for screen readers and keyboards.
 */
export function PhoneDiagram({ active, damaged, onPick }: { active: RegionId | null; damaged: Set<RegionId>; onPick: (r: RegionId) => void }) {
  const cls = (r: RegionId) =>
    `sb-region ${active === r ? "sb-active" : ""} ${damaged.has(r) ? "sb-damaged" : ""}`;
  const hit = (r: RegionId) => ({ className: cls(r), onClick: () => onPick(r), "aria-hidden": true as const });

  return (
    <svg viewBox="0 0 320 300" className="mx-auto block h-auto w-full max-w-sm select-none" role="img" aria-label="Phone diagram: tap a part to tell us about it">
      <style>{`
        .sb-region { cursor: pointer; fill: transparent; stroke: transparent; stroke-width: 3; transition: fill .15s, stroke .15s; -webkit-tap-highlight-color: transparent; }
        .sb-region:hover { fill: rgba(198,243,107,.35); }
        .sb-damaged { fill: rgba(201,59,59,.18); stroke: #C93B3B; }
        .sb-active { fill: rgba(198,243,107,.55); stroke: #173B30; }
        .sb-label { font: 700 11px var(--font-jakarta, system-ui), system-ui, sans-serif; fill: #6B756F; }
      `}</style>

      {/* ── front ── */}
      <text x="85" y="14" textAnchor="middle" className="sb-label">FRONT</text>
      <rect x="22" y="24" width="126" height="252" rx="24" fill="#E7ECE6" stroke="#173B30" strokeWidth="2.5" />
      <rect x="29" y="31" width="112" height="238" rx="18" fill="#17211C" />
      <rect x="66" y="40" width="38" height="11" rx="5.5" fill="#000" />
      <circle cx="96" cy="45.5" r="2.5" fill="#2c3a33" />
      {/* side buttons */}
      <rect x="17" y="78" width="5" height="16" rx="2" fill="#173B30" />
      <rect x="17" y="104" width="5" height="28" rx="2" fill="#173B30" />
      <rect x="17" y="138" width="5" height="28" rx="2" fill="#173B30" />
      <rect x="148" y="108" width="5" height="40" rx="2" fill="#173B30" />
      {/* bottom: port + speaker grille */}
      <rect x="74" y="273" width="22" height="5" rx="2.5" fill="#173B30" />
      {[0, 1, 2, 3].map((i) => <circle key={`l${i}`} cx={52 + i * 5} cy={275.5} r="1.3" fill="#173B30" />)}
      {[0, 1, 2, 3].map((i) => <circle key={`r${i}`} cx={103 + i * 5} cy={275.5} r="1.3" fill="#173B30" />)}

      {/* front hit areas */}
      <rect {...hit("front")} x="29" y="58" width="112" height="211" rx="16" />
      <rect {...hit("faceid")} x="29" y="31" width="112" height="27" rx="14" />
      <rect {...hit("left")} x="8" y="60" width="18" height="190" rx="6" />
      <rect {...hit("right")} x="144" y="60" width="18" height="190" rx="6" />
      <rect {...hit("top")} x="40" y="16" width="90" height="14" rx="6" />
      <rect {...hit("bottom")} x="40" y="268" width="90" height="18" rx="6" />

      {/* ── back ── */}
      <text x="243" y="14" textAnchor="middle" className="sb-label">BACK</text>
      <rect x="180" y="24" width="126" height="252" rx="24" fill="#E7ECE6" stroke="#173B30" strokeWidth="2.5" />
      <rect x="190" y="34" width="58" height="58" rx="15" fill="#d5ddd4" stroke="#173B30" strokeWidth="1.5" />
      <circle cx="206" cy="50" r="10" fill="#17211C" stroke="#6B756F" strokeWidth="2" />
      <circle cx="206" cy="76" r="10" fill="#17211C" stroke="#6B756F" strokeWidth="2" />
      <circle cx="232" cy="63" r="10" fill="#17211C" stroke="#6B756F" strokeWidth="2" />
      <circle cx="236" cy="42" r="3" fill="#FFF3BD" />
      {/* back hit areas */}
      <rect {...hit("back")} x="180" y="24" width="126" height="252" rx="24" />
      <rect {...hit("cameras")} x="186" y="30" width="66" height="66" rx="17" />

      {/* inside: a chip drawn under the phones */}
      <g onClick={() => onPick("inside")} className="cursor-pointer" aria-hidden>
        <rect className={cls("inside")} x="118" y="284" width="84" height="16" rx="8" style={{ stroke: active === "inside" ? "#173B30" : damaged.has("inside") ? "#C93B3B" : "#6B756F", strokeWidth: 1.5 }} />
        <text x="160" y="295.5" textAnchor="middle" className="sb-label" style={{ fill: "#173B30" }}>INSIDE ⚡</text>
      </g>
    </svg>
  );
}

/** Small original glyphs for each kind of damage, so customers can match what they see. */
export function DefectGlyph({ code, className = "h-9 w-9 shrink-0" }: { code: string; className?: string }) {
  const s = { fill: "none", stroke: "#173B30", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const phone = <rect x="9" y="3" width="18" height="30" rx="4" {...s} />;
  const body: Record<string, React.ReactNode> = {
    FRONT_GLASS_CRACKED: <>{phone}<path d="M18 12 l-4 6 l5 3 l-3 7 M18 12 l5 -4 M14 18 l-4 1" {...s} stroke="#C93B3B" /></>,
    FRONT_GLASS_SCRATCHES: <>{phone}<path d="M13 10 l8 -3 M12 17 l12 -5 M14 24 l9 -4" {...s} strokeWidth={1.4} /></>,
    DISPLAY_PROBLEM: <>{phone}<path d="M15 6 v24 M19 6 v24" {...s} stroke="#C93B3B" strokeWidth={1.6} /><circle cx="23" cy="20" r="1.8" fill="#17211C" /></>,
    FACE_ID_FAILURE: <><rect x="8" y="8" width="20" height="20" rx="6" {...s} /><path d="M14 15 v1 M22 15 v1 M14 22 q4 3 8 0" {...s} /><path d="M6 30 L30 6" {...s} stroke="#C93B3B" /></>,
    BACK_GLASS_CRACKED: <><rect x="9" y="3" width="18" height="30" rx="4" {...s} /><rect x="11" y="5" width="7" height="7" rx="2" {...s} strokeWidth={1.4} /><path d="M22 16 l-4 5 l4 3 l-5 6" {...s} stroke="#C93B3B" /></>,
    CAMERA_LENS_CRACKED: <><circle cx="18" cy="18" r="11" {...s} /><circle cx="18" cy="18" r="5" {...s} /><path d="M12 9 l5 7 l-2 5 l6 6" {...s} stroke="#C93B3B" /></>,
    CAMERA_FAILURE: <><rect x="5" y="10" width="26" height="18" rx="4" {...s} /><circle cx="18" cy="19" r="5" {...s} /><path d="M13 6 h10 M11 30 L25 8" {...s} stroke="#C93B3B" /></>,
    FRAME_DENTS: <><path d="M9 3 h14 a4 4 0 0 1 4 4 v8 q-4 2 0 5 v9 a4 4 0 0 1 -4 4 h-10 a4 4 0 0 1 -4 -4 z" {...s} /><path d="M27 15 q-4 2 0 5" {...s} stroke="#C93B3B" /></>,
    FRAME_BENT: <path d="M10 4 q6 14 0 28 M24 4 q6 14 0 28 M10 4 h14 M10 32 h14" {...s} />,
    BUTTON_FAILURE: <>{phone}<rect x="27" y="12" width="4" height="9" rx="1.5" {...s} stroke="#C93B3B" /></>,
    CHARGING_PORT: <><rect x="8" y="12" width="20" height="12" rx="6" {...s} /><path d="M13 18 h10" {...s} /><path d="M18 26 v6" {...s} stroke="#C93B3B" /></>,
    SPEAKER_MIC: <><path d="M8 14 h5 l6 -5 v18 l-6 -5 h-5 z" {...s} /><path d="M23 13 l6 10 M29 13 l-6 10" {...s} stroke="#C93B3B" /></>,
    CELLULAR_FAILURE: <><path d="M7 28 v-3 M12 28 v-7 M17 28 v-11 M22 28 v-15" {...s} /><path d="M25 7 l6 6 M31 7 l-6 6" {...s} stroke="#C93B3B" /></>,
    WATER_EXPOSURE: <path d="M18 5 q9 11 9 17 a9 9 0 0 1 -18 0 q0 -6 9 -17 z" {...s} />,
    NO_POWER: <><path d="M18 6 v11" {...s} /><path d="M11 10 a10 10 0 1 0 14 0" {...s} /></>,
  };
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden>
      {body[code] ?? phone}
    </svg>
  );
}
