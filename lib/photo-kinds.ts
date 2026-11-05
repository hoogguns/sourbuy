/** Guided photo slots and byte sniffing. Pure, so the upload widget and the tests can share it. */

export const PHOTO_KINDS = [
  ["FRONT_ON", "Front, screen on", "Open a white page (a blank note works) so spots and lines show up."],
  ["FRONT_OFF", "Front, screen off", "A dark screen shows cracks and scratches best. Tilt it toward a window."],
  ["BACK", "Back", "The whole back, cameras included."],
  ["SIDE", "Sides and frame", "Any dents or dings on the edges and corners."],
  ["DEFECT_CLOSEUP", "Close-up of the damage", "Get close to the crack, dent or problem area."],
  ["DETAILS", "Settings → General → About", "Just the top part: model name and capacity. No need to show the IMEI or serial."],
] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number][0];
export const isPhotoKind = (k: string): k is PhotoKind => PHOTO_KINDS.some(([v]) => v === k);

/** Trust the bytes, not the file name or the browser's Content-Type. */
export function sniffImage(b: Uint8Array): "jpeg" | "png" | "webp" | "heic" | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "webp";
  if (String.fromCharCode(...b.slice(4, 8)) === "ftyp" && /^(heic|heix|hevc|mif1|msf1)$/.test(String.fromCharCode(...b.slice(8, 12)))) return "heic";
  return null;
}

