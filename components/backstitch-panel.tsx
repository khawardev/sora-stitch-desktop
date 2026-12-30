"use client";
import { useState } from "react";
import { ElasticSlider } from "@/components/ui/elastic-slider";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { ThreadPicker } from "./thread-picker";
import { BACKSTITCH_DEFAULTS, backstitchCount } from "@/lib/backstitch";
import { DMC } from "@/lib/pattern";
import type { Backstitch, BackstitchSettings } from "@/lib/types";
import { ToolPanel } from "@/components/ui/tool-layout";

const CHIP = "grid h-7 min-w-14 place-items-center rounded-sm bg-muted px-1 text-sm font-medium text-primary tabular-nums";
const SLIDERS: { key: Exclude<keyof BackstitchSettings, "lines" | "halfHoles">; label: string; min: number; max: number; step: number; help: string; unit?: string }[] = [
  { key: "contrast", label: "Contrast boost", min: 0, max: 100, step: 1, help: "Evens out contrast locally before tracing. Finds lines in flat or washed-out areas, at the cost of some speckle elsewhere. On photos, higher keeps more lines in busy areas like hair." },
  { key: "sensitivity", label: "Sensitivity", min: 0, max: 100, step: 1, help: "Higher picks up lighter colours as lines. On photos, higher adds softer edges." },
  { key: "smoothness", label: "Smoothness", min: 0, max: 100, step: 1, help: "Higher straightens wobbly lines into fewer, longer runs." },
  { key: "minLength", label: "Shortest line", min: 0, max: 10, step: .25, unit: " st", help: "Lines shorter than this (in stitches) are dropped; twice this on photos." },
];

// Backstitch settings. `value` undefined = off. Lines are traced from the artwork by the studio whenever these change.
export function BackstitchPanel({ value, onChange, disabled, canTrace }: { value?: Backstitch; onChange: (b: Backstitch | undefined) => void; disabled: boolean; canTrace: boolean }) {
  const [picker, setPicker] = useState(false);
  const set = (patch: Partial<BackstitchSettings>) => value && onChange({ ...value, settings: { ...value.settings, ...patch } });
  const stitches = backstitchCount(value);
  return (
    <ToolPanel title="Backstitch">
      <label className="flex items-center justify-between gap-2.5">
        <span className="text-sm">Trace backstitch outlines</span>
        <input type="checkbox" disabled={disabled || (!value && !canTrace)} checked={Boolean(value)} aria-label="Backstitch"
          onChange={e => onChange(e.target.checked ? { paths: [], thread: DMC.find(t => t.code === "3371") ?? DMC[0], strands: 2, settings: BACKSTITCH_DEFAULTS } : undefined)} />
      </label>
      <p className="text-sm text-muted-foreground">
        {value ? "Traces lettering and outlines from your artwork as lines through the fabric holes. Erase the cross stitches under lettering you want in backstitch only." : canTrace ? "Turn on to trace handwriting and outlines as backstitch lines." : "Upload the original artwork to trace backstitch."}
      </p>
      {value ? (
        <fieldset className="flex flex-col gap-2" disabled={disabled}>
          <div className="flex items-center justify-between text-sm font-medium"><span>Lines</span><input type="number" min={1} max={300} className={`${CHIP} w-16 text-center`} aria-label="Most backstitch lines (number)" value={value.settings.lines} onChange={e => set({ lines: Math.max(1, Math.min(300, Math.round(Number(e.target.value)) || 1)) })} /></div>
          <ElasticSlider min={1} max={300} step={1} value={value.settings.lines} onValueChange={v => set({ lines: v })} disabled={disabled} aria-label="Most backstitch lines" />
          <p className="text-xs text-muted-foreground" role="status">{value.paths.length} lines · {stitches} stitches · ~{Math.max(1, Math.round(stitches * .15))}–{Math.max(1, Math.round(stitches * .3))} min</p>
          <div className="relative mt-1 flex items-center justify-between gap-2 text-sm font-medium">
            <span>Floss</span>
            <span className="flex items-center gap-2">
              <button type="button" className="flex cursor-pointer items-center gap-1.5 rounded-sm border bg-card px-2 py-1 text-xs" title={`DMC ${value.thread.code} ${value.thread.name}`} onClick={() => setPicker(!picker)}>
                <span className="size-4 rounded-sm" style={{ background: value.thread.hex }} />DMC {value.thread.code}
              </button>
              <Select className="h-8 w-auto px-2 text-sm" aria-label="Backstitch strands" value={value.strands} onChange={e => onChange({ ...value, strands: Number(e.target.value) })}>
                {[1, 2, 3].map(n => <option key={n} value={n}>{n} {n === 1 ? "strand" : "strands"}</option>)}
              </Select>
            </span>
            {picker ? <ThreadPicker className="absolute top-[calc(100%+8px)] left-0 z-10 w-full" current={value.thread} used={[]} help="Thread for every backstitch line." onChoose={t => { onChange({ ...value, thread: t }); setPicker(false); }} onClose={() => setPicker(false)} /> : null}
          </div>
          <details className="mt-1">
            <summary className="cursor-pointer text-sm font-medium">Advanced</summary>
            <p className="my-2 text-xs text-muted-foreground">Lines missing something, or picking up too much? Nudge these. Each change re-traces the artwork.</p>
            {SLIDERS.map(s => (
              <div key={s.key} className="mb-2" title={s.help}>
                <div className="flex items-center justify-between text-sm font-medium"><span>{s.label}</span><span className={CHIP}>{value.settings[s.key]}{s.unit ?? ""}</span></div>
                <ElasticSlider min={s.min} max={s.max} step={s.step} value={value.settings[s.key]} onValueChange={v => set({ [s.key]: v })} disabled={disabled} aria-label={s.label} />
              </div>
            ))}
            <label className="mb-2 flex items-center gap-2 text-sm font-medium" title="Lets lines also pass through square centres (the stitcher pierces the Aida square). Finer lettering on small charts.">
              <input type="checkbox" checked={Boolean(value.settings.halfHoles)} onChange={e => set({ halfHoles: e.target.checked })} disabled={disabled} />Half-hole precision
            </label>
            <button type="button" className="text-xs font-medium text-primary underline" onClick={() => set(BACKSTITCH_DEFAULTS)}>Reset to defaults</button>
          </details>
        </fieldset>
      ) : null}
    </ToolPanel>
  );
}
