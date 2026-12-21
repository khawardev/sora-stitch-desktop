"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Close as X, Search } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { Hint } from "@/components/ui/tool-layout";
import { cn } from "@/lib/utils";
import { DMC, closestThreads } from "@/lib/pattern";
import type { Thread } from "@/lib/types";


const SWATCH = "size-5 shrink-0 rounded-sm shadow-[inset_0_0_0_1px_rgb(0_0_0/.14)]";
const LABEL = "mx-1.5 mt-2 mb-1.5 text-xs font-semibold text-muted-foreground";

// Replacement thread chooser: the closest DMC shades to the current thread first, then the full searchable list.
export function ThreadPicker({ current, used, onChoose, onClose, className = "", help = "Changes every stitch in this colour. Choosing a thread already in the chart merges them. Undo restores it." }: { current: Thread; used: Thread[]; onChoose: (thread: Thread) => void; onClose: () => void; className?: string; help?: string }) {
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (root.current && !root.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [onClose]);
  const closest = useMemo(() => closestThreads(current.rgb, 10, current.code), [current]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? DMC.filter(t => (t.code + " " + t.name).toLowerCase().includes(q)) : DMC;
  }, [query]);
  const inUse = new Set(used.map(t => t.code));
  const option = (t: Thread) => (
    <button key={t.code} type="button" role="option" aria-selected={t.code === current.code} onClick={() => onChoose(t)} title={`DMC ${t.code} ${t.name}`} className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-1.5 py-2 text-left text-sm font-medium hover:bg-muted aria-selected:bg-muted">
      <span className={SWATCH} style={{ backgroundColor: t.hex }} />
      <strong className="w-10 font-medium">{t.code}</strong>
      <span className="min-w-0 flex-1 truncate">{t.name}</span>
      {inUse.has(t.code) && t.code !== current.code ? <span className="rounded-sm bg-muted px-1.5 text-xs text-muted-foreground">merge</span> : null}
    </button>
  );
  return (
    <div ref={root} className={cn("z-30 flex w-[340px] max-w-[calc(100vw-40px)] flex-col gap-2 rounded-panel bg-popover p-3 shadow-lift", className)} role="dialog" aria-label={`Replace DMC ${current.code}`}>
      <div className="flex items-center gap-2 text-sm">
        <span className={SWATCH} style={{ backgroundColor: current.hex }} />
        <span className="min-w-0 flex-1 truncate">Replace <strong className="font-semibold">DMC {current.code}</strong> <span className="text-muted-foreground">{current.name}</span></span>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close"><X /></Button>
      </div>
      <Input ref={input} icon={<Search size={14} />} placeholder="DMC number or colour name…" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search DMC threads" />
      <div className="max-h-64 overflow-auto" role="listbox">
        {!query ? <><p className={LABEL}>Closest shades</p><div className="grid grid-cols-10 gap-1 px-1.5 pb-1">{closest.map(t => <button key={t.code} type="button" className={cn(SWATCH, "aspect-square size-auto cursor-pointer transition-transform hover:scale-110")} style={{ backgroundColor: t.hex }} title={`DMC ${t.code} ${t.name}`} aria-label={`DMC ${t.code} ${t.name}`} onClick={() => onChoose(t)} />)}</div><p className={LABEL}>All DMC threads</p></> : null}
        {results.slice(0, 160).map(option)}
        {results.length > 160 ? <Hint className="p-1.5">Type to narrow {results.length - 160} more…</Hint> : null}
        {!results.length ? <Hint className="p-1.5">No matching threads. Try another name or number.</Hint> : null}
      </div>
      <Hint>{help}</Hint>
    </div>
  );
}
