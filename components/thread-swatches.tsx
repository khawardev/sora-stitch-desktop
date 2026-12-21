"use client";
import { useState } from "react";
import { Plus } from "@/components/ui/icons";
import { ThreadPicker } from "./thread-picker";
import { DMC } from "@/lib/pattern";
import type { Thread } from "@/lib/types";

export const BLACK = DMC.find(t => t.code === "310")!, WHITE = DMC.find(t => t.code === "B5200") ?? DMC.find(t => t.code === "BLANC")!;

// Colour choice as swatches: black, white and the chart's own threads, plus "+" for any DMC thread.
export function ThreadSwatches({ value, threads, onChange, disabled, label, above }: { value: Thread; threads: Thread[]; onChange: (t: Thread) => void; disabled?: boolean; label: string; above?: boolean }) {
  const [open, setOpen] = useState(false);
  const list = [...new Map([BLACK, WHITE, value, ...threads.filter(t => !t.half && !t.blend)].filter(Boolean).map(t => [t.code, t])).values()];
  return (
    <div className="relative grid gap-1">
      <div className="flex max-w-full flex-nowrap gap-1 overflow-x-auto p-0.5 [scrollbar-width:thin]" role="radiogroup" aria-label={label}>
        {list.map(t => (
          <button key={t.code} type="button" role="radio" aria-checked={t.code === value.code} title={`DMC ${t.code} ${t.name}`} disabled={disabled} onClick={() => onChange(t)}
            className="size-6 shrink-0 cursor-pointer rounded-sm border border-border transition-transform hover:scale-110 disabled:cursor-default disabled:opacity-50 aria-checked:ring-2 aria-checked:ring-foreground aria-checked:ring-offset-1 aria-checked:ring-offset-background"
            style={{ background: t.hex }} />
        ))}
        <button type="button" aria-label="Any DMC thread" title="Any DMC thread" disabled={disabled} onClick={() => setOpen(o => !o)}
          className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-sm border border-dashed border-border text-muted-foreground hover:bg-chip-hover hover:text-foreground disabled:opacity-50"><Plus size={14} /></button>
      </div>
      <span className="text-xs text-muted-foreground">DMC {value.code} {value.name}</span>
      {open && <ThreadPicker className={`absolute left-0 z-30 w-72 ${above ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]"}`} current={value} used={threads} help="Any DMC thread; it joins the chart when used."
        onChoose={t => { onChange(t); setOpen(false); }} onClose={() => setOpen(false)} />}
    </div>
  );
}
