// Photo conversion benchmark: converts every image in a folder through the real photo import path and scores each
// chart, so converter changes are measured across many photos instead of judged by eye on one. Writes a contact sheet
// (source | chart) and results.json to the output folder; when a previous results.json is there, prints the change.
// Run: node --import tsx scripts/photo-benchmark.ts <image folder> [out folder] [--width=100] [--settings='{"colors":36}']
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { convertPixels, deltaE00, isolatedCells, rgbToLab, rgbToOklab, threadChanges } from "../lib/pattern";
import { photoImportSettings } from "../lib/auto-refine";
import { DEFAULT_SETTINGS, type Pattern } from "../lib/types";

type Score = { colours: number; deltaE: number; worst5: number; lightness: number; chroma: number; isolated: number; changes: number; hueFlip: number; blur: number; grain: number; ms: number };

const args = process.argv.slice(2), flags = args.filter(a => a.startsWith("--")), [input, outArg] = args.filter(a => !a.startsWith("--"));
if (!input) throw new Error("Usage: node --import tsx scripts/photo-benchmark.ts <image folder> [out folder] [--width=100]");
const out = outArg ?? path.join(input, "benchmark"), width = Number(flags.find(f => f.startsWith("--width="))?.slice(8) ?? 100);
// Overrides applied after the photo import defaults, e.g. the editor's fixed thread count.
const overrides = JSON.parse(flags.find(f => f.startsWith("--settings="))?.slice(11) ?? "{}");

// Scores against the source averaged over each stitch's own area: what a perfect single-thread stitch would show.
// deltaE: mean ΔE00; worst5: mean of the worst 5% of stitches (plainly wrong colours); lightness/chroma: chart minus
// source in OKLab (positive = brighter / more colourful); isolated and changes are per 100 stitches; hueFlip is the %
// of stitches whose thread shows a clearly different hue (> 60°, or any tint on a neutral), like blue in black fur.
// blur: mean ΔE00 of 3×3 stitch averages (mixed in linear light), chart vs source: the colour seen from a distance,
// which is what dithering and blends aim for. grain: mean ΔE between side-by-side stitches minus the same in the source:
// the extra mottling up close (0 = as smooth as the photo).
function score(pattern: Pattern, src: { data: Buffer; width: number; height: number }, ms: number): Score {
  const { width: W, height: H } = pattern, sx = src.width / W, sy = src.height / H, errors: number[] = [];
  const lin = (v: number) => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }, srgb = (v: number) => 255 * (v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : 12.92 * v);
  const wants: (number[] | null)[] = [], gots: (number[] | null)[] = [];
  let dL = 0, dC = 0, flips = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = Math.floor(y * sy); yy < Math.max(Math.floor(y * sy) + 1, Math.floor((y + 1) * sy)); yy++)
      for (let xx = Math.floor(x * sx); xx < Math.max(Math.floor(x * sx) + 1, Math.floor((x + 1) * sx)); xx++) { const i = (yy * src.width + xx) * 3; r += src.data[i]; g += src.data[i + 1]; b += src.data[i + 2]; n++; }
    const cell = pattern.cells[y * W + x];
    if (cell < 0) { wants.push(null); gots.push(null); continue; }
    const want = [r / n, g / n, b / n], got = pattern.palette[cell].rgb;
    wants.push(want.map(lin)); gots.push(got.map(lin));
    errors.push(deltaE00(rgbToLab(want), rgbToLab(got)));
    const a = rgbToOklab(want), c = rgbToOklab(got);
    dL += c[0] - a[0]; dC += Math.hypot(c[1], c[2]) - Math.hypot(a[1], a[2]);
    // CIELab here: OKLab chroma is tiny in darks, where a navy thread in black fur is still plainly blue.
    const la = rgbToLab(want), lc = rgbToLab(got), ca = Math.hypot(la[1], la[2]), cc = Math.hypot(lc[1], lc[2]);
    const turn = Math.abs(((Math.atan2(lc[2], lc[1]) - Math.atan2(la[2], la[1])) * 180 / Math.PI + 540) % 360 - 180);
    if (cc > 6 && (ca < 3 || turn > 60)) flips++;
  }
  let blur = 0, nb = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const a = [0, 0, 0], c = [0, 0, 0]; let k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const w = wants[(y + dy) * W + x + dx], g = gots[(y + dy) * W + x + dx]; if (!w || !g) continue; for (let q = 0; q < 3; q++) { a[q] += w[q]; c[q] += g[q]; } k++; }
    if (k < 9) continue;
    blur += deltaE00(rgbToLab(a.map(v => srgb(v / 9))), rgbToLab(c.map(v => srgb(v / 9)))); nb++;
  }
  let grain = 0, ng = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x + 1 < W; x++) {
    const i = y * W + x, a = gots[i], b = gots[i + 1], c = wants[i], d = wants[i + 1];
    if (!a || !b || !c || !d) continue;
    const L = (v: number[]) => rgbToLab(v.map(srgb));
    grain += deltaE00(L(a), L(b)) - deltaE00(L(c), L(d)); ng++;
  }
  const n = errors.length, sorted = [...errors].sort((p, q) => q - p), worst = sorted.slice(0, Math.max(1, Math.round(n * .05)));
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return { colours: pattern.palette.length, deltaE: r1(errors.reduce((s, e) => s + e, 0) / n), worst5: r1(worst.reduce((s, e) => s + e, 0) / worst.length), lightness: r1(dL / n), chroma: r1(dC / n), isolated: r1(isolatedCells(pattern).length / n * 100), changes: r1(threadChanges(pattern) / n * 100), hueFlip: r1(flips / n * 100), blur: r1(blur / Math.max(1, nb)), grain: r1(grain / Math.max(1, ng)), ms };
}

async function main() {
  await mkdir(out, { recursive: true });
  const files = (await readdir(input)).filter(f => /\.(jpe?g|png|webp|avif)$/i.test(f)).sort();
  const previous: Record<string, Score> = await readFile(path.join(out, "results.json"), "utf8").then(JSON.parse).catch(() => ({}));
  const results: Record<string, Score> = {}, tiles: Buffer[] = [];
  const TILE = 360;
  for (const file of files) {
    const image = sharp(path.join(input, file)).rotate().resize(1200, 1200, { fit: "inside", withoutEnlargement: true });
    const { data, info } = await image.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const rgb = await image.clone().removeAlpha().raw().toBuffer();
    const pixels = { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
    const t = Date.now();
    const pattern = convertPixels(pixels, { ...photoImportSettings(pixels, DEFAULT_SETTINGS), width, ...overrides }, file);
    results[file] = score(pattern, { data: rgb, width: info.width, height: info.height }, Date.now() - t);
    const chart = Buffer.alloc(pattern.width * pattern.height * 3, 255);
    pattern.cells.forEach((c, i) => { if (c >= 0) chart.set(pattern.palette[c].rgb, i * 3); });
    const fit = { width: TILE, height: TILE, fit: "contain" as const, background: "#fff" };
    tiles.push(await sharp(rgb, { raw: { width: info.width, height: info.height, channels: 3 } }).resize(fit).png().toBuffer());
    tiles.push(await sharp(chart, { raw: { width: pattern.width, height: pattern.height, channels: 3 } }).resize({ ...fit, kernel: "nearest" }).png().toBuffer());
  }

  const cols = 4, rows = Math.ceil(tiles.length / cols);
  await sharp({ create: { width: cols * (TILE + 8), height: rows * (TILE + 8), channels: 3, background: "#fff" } })
    .composite(tiles.map((input, i) => ({ input, left: (i % cols) * (TILE + 8), top: Math.floor(i / cols) * (TILE + 8) }))).jpeg({ quality: 88 }).toFile(path.join(out, "contact-sheet.jpg"));
  await writeFile(path.join(out, "results.json"), JSON.stringify(results, null, 2));

  const keys: (keyof Score)[] = ["colours", "deltaE", "worst5", "lightness", "chroma", "isolated", "changes", "hueFlip", "blur", "grain", "ms"];
  const fmt = (file: string, k: keyof Score) => { const v = results[file][k], p = previous[file]?.[k]; return p === undefined || p === v ? `${v}` : `${v} (${v > p ? "+" : ""}${Math.round((v - p) * 10) / 10})`; };
  console.log(["photo".padEnd(22), ...keys.map(k => k.padStart(13))].join(""));
  for (const file of files) console.log([file.slice(0, 21).padEnd(22), ...keys.map(k => fmt(file, k).padStart(13))].join(""));
  const mean = (k: keyof Score, r: Record<string, Score>) => Math.round(Object.values(r).reduce((s, v) => s + v[k], 0) / Object.keys(r).length * 10) / 10;
  console.log(["MEAN".padEnd(22), ...keys.map(k => { const v = mean(k, results), p = Object.keys(previous).length ? mean(k, previous) : undefined; return (p === undefined || p === v ? `${v}` : `${v} (${v > p ? "+" : ""}${Math.round((v - p) * 10) / 10})`).padStart(13); })].join(""));
  console.log(`Contact sheet: ${path.join(out, "contact-sheet.jpg")}`);
}
main().catch(error => { console.error(error); process.exit(1); });
