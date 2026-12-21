import { deltaE00, flossCodes, isolatedCells, rgbToLab } from "./pattern";
import type { Pattern } from "./types";

// Confetti: stitches with no same-colour neighbour (8 around), as a share of all stitches.
export function confettiShare(p: Pick<Pattern, "width" | "height" | "cells" | "palette">): number {
  const stitched = p.cells.filter(c => c >= 0).length;
  return stitched ? isolatedCells(p as Pattern).length / stitched : 0;
}

// Clean up (0 … 1): a lone stitch takes the colour most of its neighbours share when the two are within
// strength × 40 ΔE, so low strength only merges near-identical shades and even full strength keeps strong details
// (a dark eye on skin is ~50 ΔE). Never unstitches or stitches a blank square. Two passes catch pairs left behind.
export function cleanConfetti(p: Pick<Pattern, "width" | "height" | "cells" | "palette">, strength: number): number[] {
  const limit = Math.max(0, Math.min(1, strength)) * 40, labs = p.palette.map(t => rgbToLab(t.rgb)), { width, height } = p;
  let cells = p.cells;
  for (let pass = 0; pass < 2 && limit > 0; pass++) {
    const next = cells.slice();
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c < 0) continue;
      const x = i % width, y = (i - x) / width, votes = new Map<number, number>();
      let alone = true;
      for (let dy = -1; dy <= 1 && alone; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const n = cells[ny * width + nx];
        if (n === c) { alone = false; break; }
        if (n >= 0) votes.set(n, (votes.get(n) ?? 0) + 1);
      }
      if (!alone) continue;
      let best = -1, most = 1; // at least 2 neighbours must agree
      for (const [n, v] of votes) if (v > most) { most = v; best = n; }
      if (best >= 0 && !!p.palette[best].half === !!p.palette[c].half && deltaE00(labs[c], labs[best]) <= limit) next[i] = best;
    }
    cells = next;
  }
  return cells;
}

export type Grade = "good" | "fair" | "poor";
const grade = (v: number): Grade => (v >= .8 ? "good" : v >= .5 ? "fair" : "poor");
const clamp = (v: number) => Math.max(0, Math.min(1, v));

// How smoothly the pattern stitches up (0–100), from four parts: Confetti, Palette, Blocks (colour runs along rows)
// and floss to manage. Says nothing about how it looks.
export function stitchScore(p: Pick<Pattern, "width" | "height" | "cells" | "palette">) {
  const counts = p.palette.map(() => 0);
  for (const c of p.cells) if (c >= 0) counts[c]++;
  const total = counts.reduce((a, b) => a + b, 0), used = counts.flatMap((n, i) => (n ? [i] : []));
  const confetti = confettiShare(p);
  // Typical palette size grows with the square root of the stitch count (1,800 stitches ≈ 7–15, 40,000 ≈ 18–41).
  const hi = Math.max(10, Math.min(60, Math.round(8 + Math.sqrt(total) / 6))), lo = Math.round(hi * .45);
  const rareMin = Math.max(1, Math.ceil(total * .005)), rare = used.filter(i => counts[i] < rareMin).length;
  const labs = p.palette.map(t => rgbToLab(t.rgb));
  let lookalikes = 0;
  for (const i of used) if (used.some(j => j !== i && deltaE00(labs[i], labs[j]) < 5)) lookalikes++;
  let runs = 0, runStitches = 0;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const c = p.cells[y * p.width + x];
    if (c < 0) continue;
    runStitches++;
    if (!x || p.cells[y * p.width + x - 1] !== c) runs++;
  }
  const run = runs ? runStitches / runs : 0, floss = flossCodes(p).length;
  const parts = {
    confetti: clamp(1 - (confetti - .02) / .08),
    palette: clamp(1 - Math.max(0, used.length - hi) / hi - rare / Math.max(1, used.length) * .5),
    blocks: clamp((run - 1.5) / 2.5),
    floss: clamp(1 - (floss - 30) / 30),
  };
  const score = Math.round(100 * (parts.confetti * .35 + parts.palette * .25 + parts.blocks * .25 + parts.floss * .15));
  return {
    score, total,
    confetti: { share: confetti, grade: grade(parts.confetti) },
    palette: { colours: used.length, typical: [lo, hi] as const, rare, rareMin, lookalikes, suggest: Math.max(lo, Math.min(hi, used.length - rare - Math.floor(lookalikes / 2))), grade: grade(parts.palette) },
    blocks: { run, grade: grade(parts.blocks) },
    floss: { count: floss, grade: grade(parts.floss) },
  };
}
