"use client";
import { useMemo, useState } from "react";
import { ElasticSlider } from "@/components/ui/elastic-slider";
import { cleanConfetti, confettiShare, stitchScore, type Grade } from "@/lib/quality";
import type { Pattern } from "@/lib/types";
import { ToolPanel } from "@/components/ui/tool-layout";

const CHIP = "grid h-7 min-w-14 place-items-center rounded-sm bg-muted px-1 text-sm font-medium text-primary tabular-nums";
const BUTTON = "cursor-pointer rounded-sm border bg-card px-2.5 py-1.5 text-left text-xs font-medium hover:bg-muted disabled:cursor-default disabled:opacity-50";
const LABEL: Record<Grade, string> = { good: "Good", fair: "Could be better", poor: "Needs work" };
const TONE: Record<Grade, string> = { good: "bg-emerald-100 text-emerald-800", fair: "bg-amber-100 text-amber-800", poor: "bg-red-100 text-red-800" };
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

// Clean up (lone "confetti" stitches) and the stitchability score with one-click fixes. Every fix is one undo step.
export function QualityPanel({ pattern, disabled, onCells, onDropRare, onTryColours }: {
  pattern: Pattern;
  disabled: boolean;
  onCells: (cells: number[], notice: string) => void;
  onDropRare: (min: number) => void;
  onTryColours: (n: number) => void;
}) {
  const [strength, setStrength] = useState(30);
  const score = useMemo(() => stitchScore(pattern), [pattern]);
  const preview = useMemo(() => cleanConfetti(pattern, strength / 100), [pattern, strength]);
  const left = useMemo(() => confettiShare({ ...pattern, cells: preview }), [pattern, preview]);
  const changed = preview.reduce((n, c, i) => n + (c !== pattern.cells[i] ? 1 : 0), 0);
  const clean = (s: number) => {
    const cells = cleanConfetti(pattern, s / 100), n = cells.reduce((k, c, i) => k + (c !== pattern.cells[i] ? 1 : 0), 0);
    if (!n) { onCells(pattern.cells, "No lone stitches close enough in colour to merge. Raise the strength to clean more."); return; }
    onCells(cells, `Cleaned ${n} lone stitch${n === 1 ? "" : "es"} into the colour around them. Undo brings them back.`);
  };
  const p = score.palette;
  const scoreTone = score.score >= 80 ? TONE.good : score.score >= 55 ? TONE.fair : TONE.poor;
  return (
    <ToolPanel title="Clean up & score">
      <div className="flex items-center justify-between gap-2.5">
        <span className="text-sm text-muted-foreground">Stitchability score</span>
        <span className={`grid size-10 place-items-center rounded-full text-sm font-semibold tabular-nums ${scoreTone}`} title="How smoothly the pattern stitches up, out of 100. Says nothing about how it looks.">{score.score}</span>
      </div>
      <p className="text-xs text-muted-foreground">How smoothly it stitches up, out of 100: lone stitches, palette, colour runs and floss count.</p>

      <div className="flex items-baseline justify-between text-sm">
        <span><strong className="text-lg tabular-nums">{pct(left)}</strong> confetti left</span>
        <span className="text-xs text-muted-foreground">{changed ? `${changed} to merge` : "nothing to merge"}</span>
      </div>
      <div className="relative h-1.5 rounded-full" style={{ background: "linear-gradient(90deg,#bbf7d0 0 33%,#fde68a 33% 66%,#fecaca 66%)" }} aria-hidden>
        <span className="absolute top-1/2 h-3 w-1 -translate-y-1/2 rounded-full bg-foreground" style={{ left: `${Math.min(99, left / .15 * 100)}%` }} />
      </div>
      <div className="flex justify-between text-[11px] text-muted-foreground"><span>Clean</span><span>OK</span><span>Busy</span></div>
      <div className="flex items-center justify-between text-sm font-medium" title="How different a lone stitch may be from the colour around it and still be merged. Strong details such as eyes stay even at 100%.">
        <span>Strength</span><span className={CHIP}>{strength}%</span>
      </div>
      <ElasticSlider min={0} max={100} step={1} value={strength} onValueChange={setStrength} disabled={disabled} aria-label="Clean up strength" />
      <button type="button" className={BUTTON} disabled={disabled || !changed} onClick={() => clean(strength)}>Clean up {changed ? `${changed} stitches` : ""}</button>

      <h3 className="mt-2 text-sm font-medium">What would help most</h3>
      <Card letter="F" title="Confetti" grade={score.confetti.grade} text={`${pct(score.confetti.share)} of the stitches stand alone, away from others of their colour.`}>
        {score.confetti.grade !== "good" ? <button type="button" className={BUTTON} disabled={disabled} onClick={() => { setStrength(30); clean(30); }}>Clean up to 30%</button> : null}
      </Card>
      <Card letter="O" title="Palette" grade={p.grade} text={`${p.colours} colours. Patterns this size typically have ${p.typical[0]}–${p.typical[1]}.${p.lookalikes ? ` ${p.lookalikes} have look-alikes.` : ""}${p.rare ? ` ${p.rare} are used for under half a percent.` : ""}`}>
        {p.rare ? <button type="button" className={BUTTON} disabled={disabled} onClick={() => onDropRare(p.rareMin)}>Drop {p.rare} barely used colour{p.rare === 1 ? "" : "s"}</button> : null}
        {p.suggest < p.colours ? <button type="button" className={BUTTON} disabled={disabled} onClick={() => onTryColours(p.suggest)} title="Reconverts from your image with this many colours (manual edits are replaced; Undo brings them back).">Try {p.suggest} colours</button> : null}
      </Card>
      <Card letter="L" title="Colour blocks" grade={score.blocks.grade} text={`On average ${score.blocks.run.toFixed(1)} stitches in a row share a colour.`} />
      <Card letter="W" title="Floss to manage" grade={score.floss.grade} text={`${score.floss.count} floss to keep track of as you work.`} />
    </ToolPanel>
  );
}

function Card({ letter, title, grade, text, children }: { letter: string; title: string; grade: Grade; text: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-control border bg-card p-3">
      <div className="flex items-center justify-between gap-2 text-sm font-medium">
        <span className="flex items-center gap-2"><span className="grid size-5 place-items-center rounded-sm bg-muted text-[11px] font-semibold">{letter}</span>{title}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE[grade]}`}>{LABEL[grade]}</span>
      </div>
      <p className="text-xs text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}
