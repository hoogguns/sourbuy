/**
 * Renders every brand raster from one SVG master so nothing is stretched or
 * mismatched. favicon.ico is assembled by hand: an ICO file is just a tiny
 * header plus a directory pointing at embedded PNGs (supported since Vista).
 *
 *   npx tsx scripts/gen-icons.ts
 */
import { writeFileSync, mkdirSync } from "node:fs";
import sharp from "sharp";

const F = "#173B30", L = "#C6F36B", C = "#FAFAF5", Y = "#FFF3BD";
const out = new URL("../public/", import.meta.url).pathname;
const brand = new URL("../public/brand/", import.meta.url).pathname;
mkdirSync(brand, { recursive: true });

/** The mark, drawn in a 64×64 box. bg=false omits the rounded tile. */
const mark = (bg = true, tile = F, phone = L, pulp = Y, ink = F) => `
  ${bg ? `<rect x="2" y="2" width="60" height="60" rx="16" fill="${tile}"/>` : ""}
  <rect x="18" y="8" width="28" height="48" rx="8" fill="${phone}"/>
  <circle cx="32" cy="32" r="10.5" fill="${ink}"/><circle cx="32" cy="32" r="8" fill="${pulp}"/>
  <g stroke="${ink}" stroke-width="1.6" stroke-linecap="round"><line x1="32" y1="24.5" x2="32" y2="39.5"/><line x1="25.5" y1="28.2" x2="38.5" y2="35.8"/><line x1="25.5" y1="35.8" x2="38.5" y2="28.2"/></g>
  <path d="M46 14.5 L42.6 17.6 L43.4 20.2 L39.6 23.4" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  <rect x="28" y="11" width="8" height="2.4" rx="1.2" fill="${ink}"/>`;

const svg = (w: number, h: number, body: string, bg?: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ""}${body}</svg>`;
const font = `font-family="Plus Jakarta Sans, DejaVu Sans, Arial, sans-serif" font-weight="800"`;

// ---- vector logos
const iconSvg = svg(64, 64, mark());
writeFileSync(out + "icon.svg", iconSvg);
writeFileSync(brand + "sourbuy-icon.svg", iconSvg);
writeFileSync(brand + "sourbuy-icon-white.svg", svg(64, 64, mark(true, C, F, L, C)));
const horiz = (text: string) => svg(300, 72, `<g transform="translate(4,4)">${mark()}</g><text x="82" y="49" font-size="34" ${font} fill="${text}" letter-spacing="-0.5">Sour Buy</text>`);
writeFileSync(brand + "sourbuy-horizontal.svg", horiz(F));
writeFileSync(brand + "sourbuy-horizontal-white.svg", horiz(C));
const stacked = (text: string) => svg(200, 170, `<g transform="translate(60,4) scale(1.25)">${mark()}</g><text x="100" y="150" text-anchor="middle" font-size="34" ${font} fill="${text}">Sour Buy</text>`);
writeFileSync(brand + "sourbuy-stacked.svg", stacked(F));
writeFileSync(brand + "sourbuy-stacked-white.svg", stacked(C));

// ---- rasters
const png = (s: string) => sharp(Buffer.from(s), { density: 384 }).png({ compressionLevel: 9 });
async function square(size: number, file: string, opts: { pad?: number; bg?: string } = {}) {
  const pad = opts.pad ?? 0;
  const inner = 64 / (1 - 2 * pad);
  const off = (inner - 64) / 2;
  const s = svg(size, size, `<g transform="scale(${size / inner}) translate(${off},${off})">${mark(!opts.bg)}</g>`, opts.bg);
  await png(s).resize(size, size).toFile(out + file);
}

const run = async () => {
  for (const n of [16, 32, 48]) await square(n, `icon-${n}.png`);
  await square(180, "apple-touch-icon.png", { bg: F, pad: 0.08 });
  await square(192, "icon-192.png");
  await square(512, "icon-512.png");
  await square(512, "icon-maskable-512.png", { bg: F, pad: 0.2 }); // content inside the 80% safe zone

  // favicon.ico with 16/32/48 PNG frames
  const frames = await Promise.all([16, 32, 48].map((n) => png(svg(n, n, `<g transform="scale(${n / 64})">${mark()}</g>`)).resize(n, n).toBuffer()));
  const header = Buffer.alloc(6); header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(frames.length, 4);
  let offset = 6 + 16 * frames.length;
  const dirs = frames.map((buf, i) => {
    const n = [16, 32, 48][i];
    const d = Buffer.alloc(16);
    d.writeUInt8(n, 0); d.writeUInt8(n, 1); d.writeUInt8(0, 2); d.writeUInt8(0, 3);
    d.writeUInt16LE(1, 4); d.writeUInt16LE(32, 6); d.writeUInt32LE(buf.length, 8); d.writeUInt32LE(offset, 12);
    offset += buf.length;
    return d;
  });
  writeFileSync(out + "favicon.ico", Buffer.concat([header, ...dirs, ...frames]));

  // social images
  const og = svg(1200, 630, `
    <circle cx="1040" cy="120" r="260" fill="${L}" opacity=".14"/>
    <g transform="translate(80,80) scale(1.6)">${mark(true, L, F, Y, L)}</g>
    <text x="80" y="330" font-size="66" ${font} fill="${C}" letter-spacing="-1.5">Your phone might be sour.</text>
    <text x="80" y="420" font-size="66" ${font} fill="${L}" letter-spacing="-1.5">Our offer shouldn’t be.</text>
    <text x="80" y="520" font-size="34" font-family="DejaVu Sans, Arial, sans-serif" fill="${C}" opacity=".8">Transparent iPhone buyback — cracked glass welcome.</text>`, F);
  await png(og).resize(1200, 630).toFile(out + "og-image.png");
  const social = svg(1080, 1080, `<g transform="translate(240,190) scale(9.4)">${mark(true, L, F, Y, L)}</g>
    <text x="540" y="930" text-anchor="middle" font-size="110" ${font} fill="${C}" letter-spacing="-2">Sour Buy</text>`, F);
  await png(social).resize(1080, 1080).toFile(brand + "sourbuy-social-1080.png");
  console.log("icons written");
};
run();
