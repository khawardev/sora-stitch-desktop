import type {PdfSettings} from "./pdf-settings";
import type {ColorDistanceFormula,ImageQuantization} from "image-q";
// `half`: this palette entry is worked as half stitches (one diagonal) — listed separately in the key, as patterns do.
// `blend`: two DMC threads in the needle together (one strand of each); `code` is "A+B" and `rgb` their mixed colour.
export type Thread = { code: string; name: string; hex: string; rgb: number[]; half?: boolean; blend?: [string, string] };
export type Pattern = { version: 1; title: string; width: number; height: number; cells: number[]; palette: Thread[]; fabricCount: number; strands: number; notes: string; testStitched: boolean; pdfSettings?: PdfSettings; canvas?: ChartCanvas; backstitch?: Backstitch };
// Backstitch: polylines through fabric holes (grid corners, [x0,y0,x1,y1,…]); .5 = a square's centre (pierced). Each step is one stitch, at most 2 squares long.
export type BackstitchSettings = { lines: number; contrast: number; sensitivity: number; smoothness: number; minLength: number; halfHoles?: boolean };
// halfHoles: lines may also pass through square centres (the needle pierces the Aida square) for finer lettering.
export type Backstitch = { paths: number[][]; thread: Thread; strands: number; settings: BackstitchSettings };
// The chart area the conversion was asked for, inside the (possibly margin-padded) grid. Exports keep at least this area.
export type ChartCanvas = { left: number; top: number; width: number; height: number };
export type ColorDistance = "oklab" | "ciede2000" | "bt709" | "rgb";
// "classic": plain image-q Floyd-Steinberg (Stitchfully's look); the others are the tuned linear-light diffusion.
export type Dithering = "auto" | "none" | "classic" | "floyd-steinberg" | "atkinson" | "jarvis" | "stucki" | "sierra";
export type ConversionSettings = {
  // Blended shading: in-between shades from two chosen threads mixed across neighbouring stitches (one thread per stitch, no extra skeins).
  blends?: boolean;
  // With blends: two threads in the needle (one strand each) instead of mixing across stitches. Smoothest; more work to stitch.
  blendStrands?: boolean;
  width: number; colors: number; crop: boolean; removeBackground: boolean; coverage: number; autoColors?: boolean; outlineBoost?: number; sampling?: "auto" | "photo" | "artwork"; colorDistance?: ColorDistance; dithering?: Dithering;
  // Explicit stitch height. Without it the height follows the image's aspect ratio.
  height?: number; fit?: "fit" | "fill" | "stretch"; cropX?: number; cropY?: number;
  // 2-thread blends: at most this many blend entries in the key (most useful first). Default 8.
  maxBlends?: number;
  // 0–1 share of quantisation error diffused (1 = classic error diffusion).
  ditherStrength?: number;
  // 0–1 colour grade before threads are matched: richer saturation, more contrast, deeper shadows. 0 = exact source colours.
  richness?: number;
  // Photos only: scales colour strength (chroma) before threads are matched. 1 = as photographed.
  photoChroma?: number;
  // Photos only: midtone brightening before threads are matched (0 = as photographed; blacks and whites never move).
  photoLift?: number;
  // DMC codes: always kept in the palette / never used / the only ones allowed (empty = whole catalogue).
  lockedColors?: string[]; excludedColors?: string[]; inventory?: string[];
  // Areas (0–1 shares of the chart) that keep their own outline coverage, so the main slider never changes them.
  safeAreas?: SafeArea[];
  // "stitchfully": the ImageMagick + image-q pipeline in lib/pipeline (resizeFilter, paletteDistance, ditherAlgorithm
  // apply; sampling, coverage, richness, blends and the other classic-only settings don't). Missing = classic.
  engine?: "classic" | "stitchfully";
  resizeFilter?: "Lanczos" | "LanczosSharp" | "Mitchell" | "Catrom" | "Triangle" | "Box" | "Point";
  paletteDistance?: ColorDistanceFormula; ditherAlgorithm?: ImageQuantization };
export type SafeArea = { x: number; y: number; width: number; height: number; coverage: number };
export type PixelBuffer = { width: number; height: number; data: Uint8ClampedArray };
const BASE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".split("");
const SYMBOL_PUNCT = ["#","+","%","*","=","$","&","@","!","?","/","^","~","<",">",";",":","|","-"];
const LOWER_CHARS = "abcdefghijklmnopqrstuvwxyz".split("");
const TWO_CHAR: string[] = [];
for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
  for (let d = 1; d <= 9; d++) {
    TWO_CHAR.push(`${c}${d}`);
  }
}
export const SYMBOLS: readonly string[] = [...BASE_CHARS, ...SYMBOL_PUNCT, ...LOWER_CHARS, ...TWO_CHAR];
// Largest stitch canvas a conversion makes (same as Stitchfully). Bigger requested sizes are scaled down to fit.
export const MAX_WIDTH = 1200, MAX_HEIGHT = 1200;
// Scales a requested canvas down proportionally until it fits MAX_WIDTH × MAX_HEIGHT (and never below 12 stitches).
// Without a height, `aspect` (image width ÷ height) gives the automatic height that must fit too.
export function fitCanvas(width: number, height?: number, aspect?: number): { width: number; height?: number } {
  const autoHeight = height ?? (aspect ? width / aspect : undefined);
  const k = Math.min(1, MAX_WIDTH / width, autoHeight ? MAX_HEIGHT / autoHeight : 1);
  return { width: Math.max(12, Math.round(width * k)), ...(height ? { height: Math.max(12, Math.round(height * k)) } : {}) };
}
export const DEFAULT_SETTINGS: ConversionSettings = {width:36,colors:2,crop:false,removeBackground:false,coverage:0.08,autoColors:true,outlineBoost:0,sampling:"auto",dithering:"auto"};
// What the editor (and the MCP, to give the same chart) starts from: a fixed 32-thread palette, OKLab colour distance,
// classic Floyd-Steinberg on photos and at most 8 two-thread blends (artwork is never dithered; the tuned styles start at 65% strength). Uploads keep this thread count instead of choosing colours automatically.
// richness 0: exact artwork colours by default (the owner's choice); raise it for a richer, shop-photo look.
export const EDITOR_SETTINGS: ConversionSettings = { ...DEFAULT_SETTINGS, colors: 32, autoColors: false, colorDistance: "oklab", dithering: "classic", ditherStrength: 0.5, richness: 0, maxBlends: 8 };
// Finished-size presets in inches (width × height), offered in the editor sidebar and as create_pattern's finishedSize.
export const FINISHED_SIZES = { "5x7": [5, 7], "8x10": [8, 10], "10x14": [10, 14], "12x18": [12, 18] } as const;
// Display presets: the hoop, Q-Snap or frame (inches) the finished piece goes in. Always width × height (5×7 = 5 wide, 7 tall).
export type DisplayKind = "frame" | "hoop" | "qsnap";
export const FRAME_PRESETS: readonly { label: string; kind: DisplayKind; width: number; height: number }[] = [
  ...[4, 5, 6, 7, 8, 10].map(d => ({ label: `${d}"`, kind: "hoop" as const, width: d, height: d })),
  ...[8, 11].map(d => ({ label: `${d}×${d}`, kind: "qsnap" as const, width: d, height: d })),
  ...([[5, 7], [8, 10], [11, 14], [12, 12], [16, 20]] as const).map(([w, h]) => ({ label: `${w}×${h}`, kind: "frame" as const, width: w, height: h })),
];
// Finished design size (inches) for a frame, hoop or Q-Snap: a frame leaves ½ inch in total for its edge; a hoop holds a round
// design 1 inch smaller than the hoop (the PDF only needs ¾ inch, HOOP_PAD, so a not-quite-round design still fits); a Q-Snap's
// clamps cover about ½ inch each side, so 1 inch in total.
export function displayDesignInches(kind: DisplayKind, width: number, height = width): { width: number; height: number } {
  return kind === "hoop" ? { width: width - 1, height: width - 1 } : kind === "qsnap" ? { width: width - 1, height: height - 1 } : { width: width - 0.5, height: height - 0.5 };
}
// Designs wider or taller than this get a warning (large, slow to stitch, hard to sell as a first project).
export const MAX_SIDE_STITCHES = 120;
export const oversizeWarning = (width: number, height = 0) => Math.max(width, height) > MAX_SIDE_STITCHES ? `This design is ${width}${height ? ` × ${height}` : ""} stitches: over ${MAX_SIDE_STITCHES} stitches on a side.` : null;

