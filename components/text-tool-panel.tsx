"use client";
import { Plus } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { NativeSelect as Select } from "@/components/ui/native-select";
import type { Thread } from "@/lib/types";
import { BLACK, ThreadSwatches } from "./thread-swatches";
import { MIN_OUTLINE_HEIGHT, TEXT_FONTS, type TextOptions } from "@/lib/text-fonts";

// Text tool options in the pattern editor: what to write, the font and its sizing. The editor turns these into a
// floating copy in the active colour that the stitcher drags into place and pastes.
export type TextToolSettings = TextOptions & { text: string; fontId: string; thread: Thread };
export const DEFAULT_TEXT_TOOL: TextToolSettings = { text: "Your text", fontId: "slab", height: 5, thickness: 50, letterSpacing: 0, lineSpacing: 2, thread: BLACK };
// Preset sizes (capital height in squares): the only sizing choice, kept simple on purpose.
// XS uses the tiny 3×5 pixel font, S the 5×7 one; M and up keep the chosen font.
const SIZES = [{ label: "Extra small", height: 5 }, { label: "Small", height: 7 }, { label: "Medium", height: 10 }, { label: "Large", height: 14 }, { label: "Extra large", height: 20 }, { label: "Huge", height: 30 }];

const SPOTS = [["top", "left", "↖"], ["top", "center", "↑"], ["top", "right", "↗"], ["bottom", "left", "↙"], ["bottom", "center", "↓"], ["bottom", "right", "↘"]] as const;

export function TextToolPanel({ value, onChange, placed, onPlaceAgain, onPlaceAt, threads, disabled }: { value: TextToolSettings; onChange: (v: TextToolSettings) => void; placed: boolean; onPlaceAgain: () => void; onPlaceAt: (v: "top" | "bottom", h: "left" | "center" | "right") => void; threads: Thread[]; disabled?: boolean }) {
  const font = TEXT_FONTS.find(f => f.id === value.fontId) ?? TEXT_FONTS[0], small = font.pixel || value.height < MIN_OUTLINE_HEIGHT;
  return (
    <div className="flex shrink-0 flex-wrap items-end gap-2 border-t border-border bg-tray px-2 py-2" aria-label="Text tool">
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">Text
        <textarea value={value.text} maxLength={200} rows={2} disabled={disabled} onChange={e => onChange({ ...value, text: e.target.value })}
          className="w-56 resize-y rounded-control border bg-card px-2 py-1 text-sm text-foreground" placeholder="Type your text" />
      </label>
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">Font
        <Select className="h-8 w-44 px-2 text-sm" value={value.fontId} disabled={disabled} onChange={e => onChange({ ...value, fontId: e.target.value })}>
          {TEXT_FONTS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
        </Select>
      </label>
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">Size
        <Select className="h-8 w-40 px-2 text-sm" value={SIZES.some(z => z.height === value.height) ? value.height : ""} disabled={disabled} onChange={e => onChange({ ...value, height: Number(e.target.value) })}>
          {!SIZES.some(z => z.height === value.height) && <option value="" disabled>Custom ({value.height})</option>}
          {SIZES.map(z => <option key={z.label} value={z.height}>{z.label} · {z.height} squares tall</option>)}
        </Select>
      </label>
      {small && !font.pixel ? <span className="mb-1.5 basis-full text-xs text-muted-foreground">{value.height < 7 ? "Extra small uses the tiny 3×5 pixel font (capitals)." : `Under ${MIN_OUTLINE_HEIGHT} squares tall, ${font.label} can't keep its shape, so the crisp 5×7 pixel font is used.`} Pick Medium or larger for {font.label}.</span> : null}
      <div className="grid gap-1 text-xs font-medium text-muted-foreground">Colour
        <ThreadSwatches label="Text colour" value={value.thread} threads={threads} disabled={disabled} above onChange={thread => onChange({ ...value, thread })} />
      </div>
      <div className="grid gap-1 text-xs font-medium text-muted-foreground">Place at
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="Place text at">
          {SPOTS.map(([v, h, arrow]) => {
            const name = `${v === "top" ? "Top" : "Bottom"} ${h === "center" ? "centre" : h}`;
            return <button key={name} type="button" title={name} aria-label={`Place text ${name.toLowerCase()}`} disabled={disabled || !placed} onClick={() => onPlaceAt(v, h)}
              className="grid h-7 w-9 cursor-pointer place-items-center rounded-control border border-border bg-card text-sm text-foreground hover:bg-panel-hover disabled:cursor-default disabled:opacity-50">{arrow}</button>;
          })}
        </div>
      </div>
      {placed ? (
        <span className="mb-1.5 text-xs text-muted-foreground">Drag the text into place, then press Enter or Paste.</span>
      ) : (
        <Button size="sm" variant="secondary" onClick={onPlaceAgain} disabled={disabled || !value.text.trim()}><Plus />Place text</Button>
      )}
    </div>
  );
}
