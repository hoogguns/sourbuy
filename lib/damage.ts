/**
 * The guided damage assessment, as plain data + one pure mapping function (unit-tested).
 *
 * Customers pick friendly "UI defects" on a phone diagram and answer a few follow-ups.
 * damageToEngine() turns that into the pricing engine's defect codes. Anything a customer
 * can't reasonably judge offers "Not sure", and "Not sure" is priced conservatively, never
 * as a reason to refuse.
 */

export type RegionId = "front" | "faceid" | "back" | "cameras" | "left" | "right" | "top" | "bottom" | "inside";

export const REGIONS: { id: RegionId; label: string; hint: string }[] = [
  { id: "front", label: "Screen", hint: "Glass and display" },
  { id: "faceid", label: "Top of screen", hint: "Face ID or face unlock, earpiece, front camera" },
  { id: "back", label: "Back", hint: "Back glass" },
  { id: "cameras", label: "Cameras", hint: "Lenses and camera bump" },
  { id: "left", label: "Left side", hint: "Volume and action buttons" },
  { id: "right", label: "Right side", hint: "Side button" },
  { id: "top", label: "Top edge", hint: "Frame and corners" },
  { id: "bottom", label: "Bottom edge", hint: "Port, speakers, mic" },
  { id: "inside", label: "Inside", hint: "Power, signal, water" },
];

/** What the customer can tick. Some map 1:1 to an engine code; FRONT_GLASS_CRACKED and DISPLAY_PROBLEM are resolved by follow-ups. */
export type UiDefect =
  | "FRONT_GLASS_CRACKED" | "FRONT_GLASS_SCRATCHES" | "DISPLAY_PROBLEM" | "FACE_ID_FAILURE"
  | "BACK_GLASS_CRACKED" | "CAMERA_LENS_CRACKED" | "CAMERA_FAILURE"
  | "FRAME_DENTS" | "FRAME_BENT" | "BUTTON_FAILURE"
  | "CHARGING_PORT" | "SPEAKER_MIC"
  | "CELLULAR_FAILURE" | "WATER_EXPOSURE" | "NO_POWER";

export const UI_DEFECTS: Record<UiDefect, { label: string; sub?: string }> = {
  FRONT_GLASS_CRACKED: { label: "Cracked screen glass", sub: "Any crack, even a tiny one in the corner" },
  FRONT_GLASS_SCRATCHES: { label: "Scratches on the screen", sub: "You can feel or clearly see them" },
  DISPLAY_PROBLEM: { label: "Screen looks wrong (no crack)", sub: "Lines, spots, odd colors, burn-in, touch trouble" },
  FACE_ID_FAILURE: { label: "Face ID / face unlock doesn't work", sub: "Or the front camera / earpiece is broken" },
  BACK_GLASS_CRACKED: { label: "Cracked back glass" },
  CAMERA_LENS_CRACKED: { label: "Cracked camera lens", sub: "The glass over a lens" },
  CAMERA_FAILURE: { label: "Camera doesn't work right", sub: "Blurry, black, shaky or won't focus" },
  FRAME_DENTS: { label: "Dents or dings", sub: "On the edges or corners" },
  FRAME_BENT: { label: "Bent frame", sub: "Rocks when laid flat" },
  BUTTON_FAILURE: { label: "A button doesn't work", sub: "Volume, side or action button" },
  CHARGING_PORT: { label: "Charging port trouble", sub: "Loose, won't charge, or only at an angle" },
  SPEAKER_MIC: { label: "Speaker or mic trouble", sub: "Quiet, crackly, or people can't hear you" },
  CELLULAR_FAILURE: { label: "No cell service", sub: "No signal or \"No SIM\"" },
  WATER_EXPOSURE: { label: "Got wet recently" },
  NO_POWER: { label: "Won't turn on" },
};

export const REGION_DEFECTS: Record<RegionId, UiDefect[]> = {
  front: ["FRONT_GLASS_CRACKED", "FRONT_GLASS_SCRATCHES", "DISPLAY_PROBLEM"],
  faceid: ["FACE_ID_FAILURE", "FRONT_GLASS_CRACKED"],
  back: ["BACK_GLASS_CRACKED"],
  cameras: ["CAMERA_LENS_CRACKED", "CAMERA_FAILURE"],
  left: ["BUTTON_FAILURE", "FRAME_DENTS", "FRAME_BENT"],
  right: ["BUTTON_FAILURE", "FRAME_DENTS", "FRAME_BENT"],
  top: ["FRAME_DENTS", "FRAME_BENT"],
  bottom: ["CHARGING_PORT", "SPEAKER_MIC", "FRAME_DENTS"],
  inside: ["NO_POWER", "CELLULAR_FAILURE", "WATER_EXPOSURE"],
};

/** Which regions light up on the diagram for a chosen defect. */
export function regionsFor(defect: UiDefect): RegionId[] {
  return (Object.keys(REGION_DEFECTS) as RegionId[]).filter((r) => REGION_DEFECTS[r].includes(defect));
}

export type YesNoUnsure = "YES" | "NO" | "UNSURE";
export interface FollowUp {
  key: string;
  label: string;
  /** "yn" = Yes / No / Not sure; otherwise a fixed list of choices */
  choices?: [string, string][];
}

export const FOLLOW_UPS: Partial<Record<UiDefect, FollowUp[]>> = {
  FRONT_GLASS_CRACKED: [
    { key: "crack.display", label: "Does the display show a normal, clear image?" },
    { key: "crack.touch", label: "Does touch work everywhere on the screen?" },
    { key: "crack.marks", label: "Any colored lines, black spots or odd colors?" },
    { key: "crack.faceid", label: "Does Face ID or face unlock still work? (Not sure is fine, or if yours has a home button.)" },
    { key: "crack.lifting", label: "Is the glass lifting or separating from the frame?" },
  ],
  BACK_GLASS_CRACKED: [
    { key: "back.kind", label: "How bad is it?", choices: [["HAIRLINE", "Hairline crack"], ["MULTIPLE", "Several cracks"], ["MISSING", "Pieces missing"], ["UNSURE", "Not sure"]] },
    { key: "back.camera", label: "Does the cracking reach the camera area?" },
  ],
  NO_POWER: [
    { key: "power.signs", label: "Any vibration, sound or light when you hold the side button?" },
    { key: "power.charging", label: "Does a charging symbol appear when it's plugged in?" },
    { key: "power.water", label: "Has it been wet recently?" },
  ],
  CELLULAR_FAILURE: [
    { key: "cell.locked", label: "Could it be locked to a carrier?" },
    { key: "cell.nosim", label: "Does it say \"No SIM\" or \"SOS only\" even with a working SIM or eSIM?" },
    { key: "cell.blocked", label: "Has a carrier told you the IMEI is blocked or blacklisted?" },
  ],
};

/** Display problems without a crack: what the customer sees, mapped to engine codes. */
export const SCREEN_ISSUES: [string, string, string][] = [
  ["LINES", "Lines across the screen", "DISPLAY_LINES"],
  ["SPOTS", "Black spots or dead pixels", "DEAD_PIXELS"],
  ["COLORS", "Odd colors, green or pink tint", "DISPLAY_DISCOLORATION"],
  ["BURN", "Ghost image that never goes away (burn-in)", "SCREEN_BURN_IN"],
  ["TOUCH", "Touch doesn't work everywhere", "TOUCH_FAILURE"],
  ["BLACK", "No picture at all", "DISPLAY_DEAD"],
];
export const SCREEN_ISSUES_KEY = "screen.issues";

export interface DamageInput {
  defects: string[];
  /** follow-up answers, keyed as in FOLLOW_UPS (plus SCREEN_ISSUES_KEY as a comma list) */
  f: Record<string, string>;
}

export interface EngineDamage {
  defects: string[];
  followUps: Record<string, string>;
  /** customer said the IMEI is blocked: we can't buy it, so the quote must say so */
  restricted: boolean;
}

/** Can the customer continue from the damage step? Returns the problem, or null. */
export function damageIncomplete(d: DamageInput): string | null {
  if (!d.defects.length) return "Pick at least one thing, or go back and choose an overall condition.";
  if (d.defects.includes("DISPLAY_PROBLEM") && !(d.f[SCREEN_ISSUES_KEY] ?? "").split(",").filter(Boolean).length)
    return "Tell us what the screen is doing.";
  return null;
}

export function damageToEngine(d: DamageInput): EngineDamage {
  const out = new Set<string>();
  const f = d.f ?? {};
  const followUps: Record<string, string> = {};
  const ui = new Set(d.defects);

  for (const code of ui) {
    if (code === "FRONT_GLASS_CRACKED" || code === "DISPLAY_PROBLEM") continue;
    if (code in UI_DEFECTS) out.add(code);
  }

  if (ui.has("FRONT_GLASS_CRACKED")) {
    const display = f["crack.display"] ?? "UNSURE";
    const touch = f["crack.touch"] ?? "UNSURE";
    const marks = f["crack.marks"] ?? "UNSURE";
    // Only a clearly healthy display gets the cheap glass-only price. "Not sure" is priced as a display
    // repair, and inspection raises the offer if the display turns out fine.
    const healthy = display === "YES" && touch === "YES" && marks === "NO";
    out.add(healthy ? "FRONT_GLASS_CRACKED_DISPLAY_OK" : "FRONT_GLASS_CRACKED_DISPLAY_DEFECTS");
    if (touch === "NO") out.add("TOUCH_FAILURE");
    if (display === "NO") out.add("DISPLAY_DEAD");
    if (f["crack.faceid"] === "NO") out.add("FACE_ID_FAILURE");
  }

  if (ui.has("DISPLAY_PROBLEM")) {
    const chosen = (f[SCREEN_ISSUES_KEY] ?? "").split(",").filter(Boolean);
    for (const [key, , engine] of SCREEN_ISSUES) if (chosen.includes(key)) out.add(engine);
  }

  if (ui.has("NO_POWER") && f["power.water"] === "YES") out.add("WATER_EXPOSURE");

  // Keep only follow-ups for defects the customer actually ticked, so stale answers don't leak in.
  for (const [code, list] of Object.entries(FOLLOW_UPS)) {
    if (!ui.has(code)) continue;
    for (const q of list ?? []) if (f[q.key]) followUps[q.key] = f[q.key];
  }
  if (ui.has("DISPLAY_PROBLEM") && f[SCREEN_ISSUES_KEY]) followUps[SCREEN_ISSUES_KEY] = f[SCREEN_ISSUES_KEY];

  return { defects: [...out].sort(), followUps, restricted: ui.has("CELLULAR_FAILURE") && f["cell.blocked"] === "YES" };
}

/** Iteration-2 drafts stored the crack answers as display/touch/marks. Carry them forward. */
export function migrateLegacy(a: { display?: string; touch?: string; marks?: string; f?: Record<string, string> }): Record<string, string> {
  const f = { ...(a.f ?? {}) };
  if (a.display && !f["crack.display"]) f["crack.display"] = a.display;
  if (a.touch && !f["crack.touch"]) f["crack.touch"] = a.touch;
  if (a.marks && !f["crack.marks"]) f["crack.marks"] = a.marks;
  return f;
}
