"use client";
import { Minus } from "@/components/ui/icons";
import { Plus } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { MIN_OUTLINE_HEIGHT, TEXT_FONTS, type TextOptions } from "@/lib/text-fonts";

// Text tool options in the pattern editor: what to write, the font and its sizing. The editor turns these into a
// floating copy in the active colour that the stitcher drags into place and pastes.
export type TextToolSettings = TextOptions & { text: string; fontId: string };
export const DEFAULT_TEXT_TOOL: TextToolSettings = { text: "Your text", fontId: "slab", height: 12, thickness: 50, letterSpacing: 0, lineSpacing: 2 };
const NUMBERS: { key: keyof TextOptions; label: string; min: number; max: number; title: string }[] = [
  { key: "height", label: "Height", min: 5, max: 80, title: "How many squares tall the capital letters are" },
  { key: "thickness", label: "Weight", min: 0, max: 100, title: "Thickness of the letter strokes" },
  { key: "letterSpacing", label: "Letters", min: -2, max: 10, title: "Squares added between letters (they never touch)" },
  { key: "lineSpacing", label: "Lines", min: 0, max: 20, title: "Empty rows between lines of text" },
];

export function TextToolPanel({ value, onChange, placed, onPlaceAgain, onResizeDesign, colorHex, disabled }: { value: TextToolSettings; onChange: (v: TextToolSettings) => void; placed: boolean; onPlaceAgain: () => void; onResizeDesign: () => void; colorHex: string; disabled?: boolean }) {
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
      {NUMBERS.map(n => {
        const off = disabled || (n.key === "thickness" && Boolean(small)) || (n.key === "lineSpacing" && !value.text.includes("\n"));
        const set = (v: number) => { if (Number.isFinite(v)) onChange({ ...value, [n.key]: Math.max(n.min, Math.min(n.max, Math.round(v))) }); };
        return (
          <div key={n.key} className="grid gap-1 text-xs font-medium text-muted-foreground" title={n.title}>{n.label}
            <div className="flex h-8 items-center rounded-control border bg-card has-disabled:opacity-50 [&_button]:grid [&_button]:h-full [&_button]:w-7 [&_button]:cursor-pointer [&_button]:place-items-center [&_button]:text-foreground [&_button:hover:not(:disabled)]:bg-muted [&_button:disabled]:cursor-default">
              <button type="button" aria-label={`Less ${n.label.toLowerCase()}`} disabled={off || value[n.key] <= n.min} onClick={() => set(value[n.key] - (n.key === "thickness" ? 10 : 1))}><Minus size={14} /></button>
              <input type="number" aria-label={n.label} className="h-full w-10 bg-transparent text-center text-sm text-foreground tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" min={n.min} max={n.max} value={value[n.key]} disabled={off}
                onChange={e => set(Number(e.target.value))} />
              <button type="button" aria-label={`More ${n.label.toLowerCase()}`} disabled={off || value[n.key] >= n.max} onClick={() => set(value[n.key] + (n.key === "thickness" ? 10 : 1))}><Plus size={14} /></button>
            </div>
          </div>
        );
      })}
      {small && !font.pixel ? <span className="mb-1.5 basis-full text-xs text-muted-foreground">Under {MIN_OUTLINE_HEIGHT} squares tall, {font.label} can&apos;t keep its shape, so the crisp hand-drawn pixel font is used. Raise Height to {MIN_OUTLINE_HEIGHT}+ for {font.label}.</span> : null}
      <span className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground" title="Text uses the active thread; pick another in the palette to change it">
        <span className="size-4 rounded-sm border border-border" style={{ background: colorHex }} />Colour
      </span>
      {placed ? (
        <span className="mb-1.5 text-xs text-muted-foreground">Drag the text into place, then press Enter or Paste.</span>
      ) : (
        <Button size="sm" variant="secondary" onClick={onPlaceAgain} disabled={disabled || !value.text.trim()}><Plus />Place text</Button>
      )}
      <Button size="sm" variant="ghost" onClick={onResizeDesign} disabled={disabled} title="Pick up the whole design to shrink it (drag its corner) and move it, making room for text">Resize design</Button>
    </div>
  );
}
