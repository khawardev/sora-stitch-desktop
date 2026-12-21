// Fabric colour for mockups, like bestselling listings: a soft pastel Aida that complements the design (a hue the design
// does not use, ideally opposite its main colour) and never matches or closely resembles a major thread colour, so every
// area, outline and letter stands out. A broad palette gets neutral cream, ivory or oatmeal. Plus a plain backdrop tint.
type RGB = [number, number, number];
export type FabricChoice = { name: string; hex: string; rgb: RGB; minDelta: number; score: number };

// Shades measured from bestselling reference listings (Dec 2026), plus mint and butter as extras; darks only as a fallback.
export const FABRICS: { name: string; hex: string; neutral?: boolean; dark?: boolean; penalty?: number }[] = [
  { name: "peach pink", hex: "#FBD4CB" }, { name: "baby blue", hex: "#C2DCF4" }, { name: "lavender", hex: "#D3BBDC" },
  { name: "orchid", hex: "#DCBAD4" }, { name: "sage green", hex: "#D2D5B4" }, { name: "mint", hex: "#CFE8DC" },
  { name: "blush pink", hex: "#F4C9CF" }, { name: "butter yellow", hex: "#F6E7B0", penalty: 0.35 },
  { name: "cream", hex: "#F3EAD3", neutral: true }, { name: "oatmeal", hex: "#DDD0B8", neutral: true },
  { name: "forest green", hex: "#2F4A3A", dark: true }, { name: "navy", hex: "#22304D", dark: true },
];
// Below this CIE76 difference two colours read as "closely resembling" at stitch size.
export const MIN_CONTRAST = 16;
// White, near-white and pale grey threads are outlined and read fine on a light pastel (white daisies on peach, snow on sage), so they need less.
export const MIN_CONTRAST_WHITE = 10;
const isWhite = (c: RGB) => { const [l, a, b] = lab(c); return l > 70 && Math.hypot(a, b) < 5; };
// A thread covering at least this share of the stitches is a major colour.
const MAJOR_SHARE = 0.04;

export const hexRgb = (hex: string): RGB => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as RGB;
export const rgbHex = (c: RGB) => "#" + c.map(v => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
function lab([r, g, b]: RGB) {
  const lin = (v: number) => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; };
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const f = (t: number) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047), y = f(R * 0.2126 + G * 0.7152 + B * 0.0722), z = f((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export const deltaE = (a: RGB, b: RGB) => { const [p, q] = [lab(a), lab(b)]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
// Hue in degrees and a 0-1 chroma; grey-ish colours (chroma < 0.15) count as having no hue.
function hue([r, g, b]: RGB) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return { h: 0, c: 0 };
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, c: d / 255 };
}
const hueGap = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

// Every fabric scored and ranked. Passing fabrics (contrast ≥ MIN_CONTRAST with every major coloured thread, ≥ MIN_CONTRAST_WHITE with whites) come first, best
// score first; a broad palette (4+ hue families) puts the neutrals first; if none passes, the highest contrast leads.
export function rankFabrics(threads: { rgb: RGB; share: number }[]): { broad: boolean; mainHue?: number; ranked: FabricChoice[] } {
  const major = threads.filter(t => t.share >= MAJOR_SHARE);
  const pool = major.length ? major : threads;
  const colored = pool.map(t => ({ ...hue(t.rgb), share: t.share })).filter(t => t.c >= 0.15);
  const broad = new Set(colored.map(t => Math.floor(t.h / 30) % 12)).size >= 4;
  // Share-and-chroma weighted circular mean of the coloured threads: the design's main colour.
  const [sx, sy] = colored.reduce(([x, y], t) => [x + Math.cos(t.h * Math.PI / 180) * t.share * t.c, y + Math.sin(t.h * Math.PI / 180) * t.share * t.c], [0, 0]);
  const mainHue = colored.length ? (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360 : undefined;
  const all = FABRICS.map(f => {
    const rgb = hexRgb(f.hex), deltas = pool.map(t => ({ d: deltaE(rgb, t.rgb), white: isWhite(t.rgb) }));
    const minDelta = Math.round(Math.min(...deltas.map(x => x.d))), ok = deltas.every(x => x.d >= (x.white ? MIN_CONTRAST_WHITE : MIN_CONTRAST));
    // Complement: 1 when opposite the main colour; neutrals sit in the middle; darks only as a last resort.
    const complement = f.neutral || mainHue === undefined ? (broad ? 1 : 0.35) : hueGap(hue(rgb).h, mainHue) / 180;
    const score = +(complement + Math.min(minDelta, 45) / 45 * 0.3 - (f.dark ? 0.6 : 0) - (f.penalty ?? 0)).toFixed(2);
    return { name: f.name, hex: f.hex, rgb, minDelta, ok, score };
  });
  const strip = ({ ok: _ok, ...f }: (typeof all)[number]) => f;
  const pass = all.filter(f => f.ok).sort((a, b) => b.score - a.score).map(strip);
  const fail = all.filter(f => !f.ok).sort((a, b) => b.minDelta - a.minDelta).map(strip);
  return { broad, mainHue, ranked: [...pass, ...fail] };
}

// Plain backdrops. Default "tone": the fabric's own colour, a little deeper and softer, so the backdrop complements the
// fabric and the lighter Aida still stands out inside the frame. "linen" (warm neutral) and "dusty" are alternatives.
export const LINEN: RGB = [234, 223, 207];
export function backdropFor(fabric: RGB, style: "tone" | "linen" | "dusty" = "tone"): RGB {
  if (style === "linen") return LINEN;
  const grey: RGB = style === "dusty" ? [150, 135, 125] : [120, 114, 108], mix = style === "dusty" ? 0.45 : 0.18;
  return fabric.map((v, i) => v * (1 - mix) + grey[i] * mix) as RGB;
}
