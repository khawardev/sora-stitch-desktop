import { applyPaletteSync, utils } from "image-q";
import type { ColorDistance, Thread } from "./types";
import { colorDistance, type Lab } from "./pattern";

// Limited-palette selection from real threads. Palette choice and per-stitch assignment stay separate: this only picks
// which threads the chart may use; convertPixels assigns (and optionally dithers) every stitch afterwards.
//  1. Histogram of stitch colours at chart resolution, keyed to 1 ΔE Lab bins. Weights are count^0.75 for artwork, so a
//     large background can't starve small eyes, noses and lettering of palette slots. Photos use plain counts: their big
//     shaded areas (a shirt, a sky) need the slots for in-between shades, or they jump from shade to shade.
//  2. Weighted Lab k-means with k-means++ seeding from a fixed-seed PRNG and index tie-breaks (deterministic).
//  3. Each centre maps to its nearest real thread; duplicates merge and freed slots go to whichever candidate thread
//     cuts the remaining error most. Candidates are only threads that are nearest to some image colour.
//  4. Swap refinement: replace a chosen thread with a candidate whenever that lowers the total error.
//  5. Pruning: drop threads whose removal costs less than `minGain` mean ΔE, so the colour count is a maximum.
// Locked threads are always kept; the catalogue passed in already excludes banned or out-of-inventory threads.

const WEIGHT_POWER = 0.75;
// A colour further than this (ΔE) from every chosen thread reads as plainly the wrong colour.
const DISTINCT = 12;
const SEED = 0x5eed;

export type PaletteOptions = { max: number; method: ColorDistance; catalog: Thread[]; catalogLabs: Lab[]; locked?: Thread[]; minGain?: number; weightPower?: number; counts?: number[] };

// mulberry32: tiny, well-distributed and reproducible across engines.
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Bins start at 1 ΔE and coarsen until at most `maxBins` remain, which bounds the cost of palette search on photos.
// `counts`: how many pixels each colour stands for (photos pass the unique colours of the cleaned image).
export function colorHistogram(colors: (number[] | null)[], labs: (Lab | null)[], maxBins = 3000, weightPower = WEIGHT_POWER, counts?: number[]) {
  for (let size = 1; ; size *= 1.5) {
    const bins = new Map<string, { rgb: number[]; lab: Lab; count: number }>();
    colors.forEach((rgb, i) => {
      const lab = labs[i];
      if (!rgb || !lab) return;
      const key = lab.map(v => Math.round(v / size)).join(","), n = counts?.[i] ?? 1;
      const bin = bins.get(key);
      if (!bin) { bins.set(key, { rgb: [...rgb], lab: [...lab] as Lab, count: n }); return; }
      // Running mean keeps the bin's representative colour exact rather than the first one seen.
      bin.count += n;
      const f = n / bin.count;
      for (let c = 0; c < 3; c++) { bin.rgb[c] += (rgb[c] - bin.rgb[c]) * f; bin.lab[c] += (lab[c] - bin.lab[c]) * f; }
    });
    if (bins.size > maxBins) continue;
    // Sorted keys: an order that only depends on the colours present.
    return [...bins.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, bin]) => ({ ...bin, weight: bin.count ** weightPower }));
  }
}

const sq = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

export function weightedKMeans(points: Lab[], weights: number[], k: number, iterations = 16): Lab[] {
  const n = points.length, rand = random(SEED);
  if (n <= k) return points.map(p => [...p] as Lab);
  const centres: Lab[] = [];
  // k-means++: first centre by weight, then proportional to weight × squared distance to the nearest centre.
  const dist = new Float64Array(n).fill(Infinity);
  const pick = (score: (i: number) => number) => {
    let total = 0;
    for (let i = 0; i < n; i++) total += score(i);
    if (total <= 0) return -1;
    let r = rand() * total;
    for (let i = 0; i < n; i++) { r -= score(i); if (r <= 0) return i; }
    return n - 1;
  };
  while (centres.length < k) {
    const i = pick(centres.length ? j => weights[j] * dist[j] : j => weights[j]);
    if (i < 0) break;
    centres.push([...points[i]] as Lab);
    for (let j = 0; j < n; j++) dist[j] = Math.min(dist[j], sq(points[j], points[i]));
  }
  const assign = new Int32Array(n);
  for (let it = 0; it < iterations; it++) {
    let moved = 0;
    for (let i = 0; i < n; i++) {
      let best = 0, d = Infinity;
      for (let c = 0; c < centres.length; c++) { const e = sq(points[i], centres[c]); if (e < d) { d = e; best = c; } }
      if (assign[i] !== best || it === 0) { assign[i] = best; moved++; }
    }
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) { const s = sums[assign[i]], w = weights[i]; s[0] += points[i][0] * w; s[1] += points[i][1] * w; s[2] += points[i][2] * w; s[3] += w; }
    sums.forEach((s, c) => { if (s[3] > 0) centres[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
    if (!moved) break;
  }
  return centres;
}

export function selectPalette(colors: (number[] | null)[], labs: (Lab | null)[], options: PaletteOptions): Thread[] {
  const { method, catalog, catalogLabs } = options;
  if (!catalog.length) throw new Error("No threads are available. Allow more threads or clear the excluded colours.");
  const hist = colorHistogram(colors, labs, 3000, options.weightPower, options.counts);
  if (!hist.length) return [];
  const distTo = (h: { rgb: number[]; lab: Lab }, t: number) => colorDistance(h.rgb, catalog[t].rgb, method, h.lab, catalogLabs[t]);
  const nearest = (rgb: number[], lab: Lab) => {
    let best = 0, d = Infinity;
    for (let t = 0; t < catalog.length; t++) { const e = colorDistance(rgb, catalog[t].rgb, method, lab, catalogLabs[t]); if (e < d) { d = e; best = t; } }
    return best;
  };
  // Candidate threads: the nearest real thread for each histogram colour (plus locked ones).
  const lockedIdx = (options.locked ?? []).map(l => catalog.findIndex(t => t.code === l.code)).filter(i => i >= 0);
  const candidates = [...new Set([...lockedIdx, ...hist.map(h => nearest(h.rgb, h.lab))])].sort((a, b) => a - b);
  // Precomputed distance table [histogram colour][candidate] makes swap evaluation a lookup.
  const P = candidates.length, H = hist.length, table = new Float64Array(H * P);
  for (let h = 0; h < H; h++) for (let p = 0; p < P; p++) table[h * P + p] = distTo(hist[h], candidates[p]);
  const weights = hist.map(h => h.weight), totalWeight = weights.reduce((a, b) => a + b, 0);
  // For each colour: distance to its best and second-best chosen thread, and which slot is best. Swaps, additions
  // and removals then cost O(colours) each.
  const d1 = new Float64Array(H), d2 = new Float64Array(H), i1 = new Int32Array(H);
  const update = (chosen: number[]) => {
    let total = 0;
    for (let h = 0; h < H; h++) {
      let a = Infinity, b = Infinity, ia = -1;
      for (let s = 0; s < chosen.length; s++) { const e = table[h * P + chosen[s]]; if (e < a) { b = a; a = e; ia = s; } else if (e < b) b = e; }
      d1[h] = a; d2[h] = b; i1[h] = ia; total += weights[h] * a;
    }
    return total;
  };
  // Total error if slot `s` held candidate `p` (s = -1 adds p; p = -1 removes slot s).
  const costWith = (s: number, p: number) => {
    let total = 0;
    for (let h = 0; h < H; h++) {
      const kept = i1[h] === s ? d2[h] : d1[h], e = p >= 0 ? table[h * P + p] : Infinity;
      total += weights[h] * (e < kept ? e : kept);
    }
    return total;
  };
  const max = Math.max(options.max, lockedIdx.length);
  // Total error favours big smooth areas, so a 4-stitch eye can lose its thread to one more background shade. About
  // 15% of the slots are held back and later go to the threads that best fix colours left plainly wrong (> DISTINCT).
  const reserve = max >= 4 ? Math.max(1, Math.round(max * 0.15)) : 0, main = max - reserve;
  const locked = new Set(lockedIdx.map(i => candidates.indexOf(i)));
  // Cluster centres → nearest candidate thread, deduplicated.
  const chosen: number[] = [...locked];
  const centres = weightedKMeans(hist.map(h => h.lab), weights, Math.min(main, H));
  for (const centre of centres) {
    // The histogram colour closest to the centre stands in for it, so every metric (RGB ones too) can score it.
    let h0 = 0, dh = Infinity;
    hist.forEach((h, i) => { const e = sq(h.lab, centre); if (e < dh) { dh = e; h0 = i; } });
    let best = 0, d = Infinity;
    for (let p = 0; p < P; p++) if (table[h0 * P + p] < d) { d = table[h0 * P + p]; best = p; }
    if (chosen.length < main && !chosen.includes(best)) chosen.push(best);
  }
  // Fill slots freed by duplicate mappings with whichever candidate reduces the error most.
  let current = update(chosen);
  while (chosen.length < main) {
    let best = -1, bestCost = current;
    for (let p = 0; p < P; p++) if (!chosen.includes(p)) { const c = costWith(-1, p); if (c < bestCost - 1e-9) { bestCost = c; best = p; } }
    if (best < 0) break;
    chosen.push(best); current = update(chosen);
  }
  // Swap refinement against the real thread palette.
  for (let pass = 0; pass < 3; pass++) {
    let improved = false;
    for (let s = 0; s < chosen.length; s++) {
      if (locked.has(chosen[s])) continue;
      let best = -1, bestCost = current;
      for (let p = 0; p < P; p++) {
        if (chosen.includes(p)) continue;
        const c = costWith(s, p);
        if (c < bestCost - 1e-9) { bestCost = c; best = p; }
      }
      if (best >= 0) { chosen[s] = best; current = update(chosen); improved = true; }
    }
    if (!improved) break;
  }
  // Tonal extremes first: the darkest and lightest colours (in 2+ stitches) carry outlines, pupils and highlights.
  const solid = hist.map((h, i) => i).filter(i => hist[i].count >= 2);
  for (const extreme of [solid.reduce((a, b) => (hist[b].lab[0] < hist[a].lab[0] ? b : a), solid[0]), solid.reduce((a, b) => (hist[b].lab[0] > hist[a].lab[0] ? b : a), solid[0])]) {
    if (extreme === undefined || chosen.length >= max || d1[extreme] <= DISTINCT) continue;
    let best = 0;
    for (let p = 1; p < P; p++) if (table[extreme * P + p] < table[extreme * P + best]) best = p;
    if (!chosen.includes(best)) { chosen.push(best); current = update(chosen); }
  }
  // Reserved slots: squared excess over DISTINCT, so one badly wrong eye outweighs many slightly-off gradient shades.
  while (chosen.length < max) {
    let best = -1, gain = 0;
    for (let p = 0; p < P; p++) {
      if (chosen.includes(p)) continue;
      let g = 0;
      for (let h = 0; h < H; h++) { const e = d1[h] - DISTINCT; if (e > 0) { const f = Math.max(0, table[h * P + p] - DISTINCT); if (f < e) g += weights[h] * (e * e - f * f); } }
      if (g > gain) { gain = g; best = p; }
    }
    // Nothing plainly wrong left: spend the slot on overall error instead.
    if (best < 0) for (let p = 0, c0 = current; p < P; p++) if (!chosen.includes(p)) { const c = costWith(-1, p); if (c < c0 - 1e-9) { c0 = c; best = p; } }
    if (best < 0) break;
    chosen.push(best); current = update(chosen);
  }
  // Prune threads that add almost nothing (near-identical shades), cheapest first; never a detail's only close match.
  const isSoleCover = (s: number) => { for (let h = 0; h < H; h++) if (i1[h] === s && d1[h] <= DISTINCT && d2[h] > DISTINCT) return true; return false; };
  const minGain = (options.minGain ?? 0) * totalWeight;
  while (chosen.length > 1) {
    let drop = -1, dropCost = Infinity;
    for (let s = 0; s < chosen.length; s++) {
      if (locked.has(chosen[s]) || isSoleCover(s)) continue;
      const c = costWith(s, -1);
      if (c < dropCost) { dropCost = c; drop = s; }
    }
    if (drop < 0 || dropCost - current >= minGain) break;
    chosen.splice(drop, 1); current = update(chosen);
  }
  return chosen.map(p => catalog[candidates[p]]);
}

// Classic Floyd–Steinberg (image-q, sRGB, no clamping or edge limits) of an RGBA image onto `threads`.
// Returns the thread index for every pixel; alpha is ignored (callers skip the pixels they don't stitch).
// `method` picks image-q's distance: rgb → euclidean, bt709 → euclidean-bt709, ciede2000 and oklab (no image-q equivalent)
// → ciede2000. Plain RGB distance for oklab sprinkled off-hue threads through photos (orange in a navy suit, grey in
// greens); 9 photos at 24/32 threads, blurred ΔE00 2.8/2.4 → 2.0/1.7.
export function ditherOnto(data: ArrayLike<number>, width: number, height: number, threads: Thread[], method: ColorDistance = "bt709"): Int32Array {
  const palette = new utils.Palette();
  for (const t of threads) palette.add(utils.Point.createByRGBA(t.rgb[0], t.rgb[1], t.rgb[2], 255));
  const opaque = Uint8Array.from(data);
  for (let i = 3; i < opaque.length; i += 4) opaque[i] = 255;
  const out = applyPaletteSync(utils.PointContainer.fromUint8Array(opaque, width, height), palette, { colorDistanceFormula: method === "rgb" ? "euclidean" : method === "bt709" ? "euclidean-bt709" : "ciede2000", imageQuantization: "floyd-steinberg" }).toUint8Array();
  const index = new Map<number, number>();
  threads.forEach((t, i) => { const k = (t.rgb[0] << 16) | (t.rgb[1] << 8) | t.rgb[2]; if (!index.has(k)) index.set(k, i); });
  const result = new Int32Array(width * height);
  for (let i = 0; i < result.length; i++) result[i] = index.get((out[i * 4] << 16) | (out[i * 4 + 1] << 8) | out[i * 4 + 2]) ?? 0;
  return result;
}

// 30+ colours, the Stitchfully way: dither the cleaned image onto every available thread, count the threads it used,
// then weighted k-means over those used threads only; each centre takes its nearest used thread. Pass a small image
// (CIEDE2000 against the whole catalogue is slow): only which threads get used, and how much, matters here.
export function ditheredCatalogPalette(data: ArrayLike<number>, width: number, height: number, catalog: Thread[], catalogLabs: Lab[], count: number): Thread[] {
  const cells = ditherOnto(data, width, height, catalog, "ciede2000"), used = new Map<number, number>();
  for (let i = 0; i < cells.length; i++) if (data[i * 4 + 3] >= 128) used.set(cells[i], (used.get(cells[i]) ?? 0) + 1);
  const ids = [...used.keys()].sort((a, b) => a - b);
  if (ids.length <= count) return ids.map(i => catalog[i]);
  const picked = new Set<number>();
  for (const centre of weightedKMeans(ids.map(i => catalogLabs[i]), ids.map(i => used.get(i)!), count)) {
    let best = ids[0], d = Infinity;
    for (const i of ids) { const e = sq(catalogLabs[i], centre); if (e < d) { d = e; best = i; } }
    picked.add(best);
  }
  // Centres sharing a thread free slots: the most-stitched remaining threads fill them.
  for (const i of [...ids].sort((a, b) => used.get(b)! - used.get(a)! || a - b)) { if (picked.size >= count) break; picked.add(i); }
  return [...picked].map(i => catalog[i]);
}
