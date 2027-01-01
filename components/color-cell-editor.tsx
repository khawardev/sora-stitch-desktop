"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useCanvasKeys } from "@/components/use-canvas-keys";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Eraser, GridTable, Hand, Minus, Palette, Pencil, Pipette, Plus, Redo, Undo } from "@/components/ui/icons";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { cellAt, colorStats, COLORS, eachCell, gridSpan, isSpare, neighbours, paintGrid, reach, removeStrays, type ColorGrid, type Shape } from "@/lib/color-mosaic";

const VIEWS = { edit: "Finished", puzzle: "Puzzle page", source: "Original" } as const;
// Q W E R G as in the cross stitch editor; F fills.
const TOOLS = [
  { id: "pan", icon: Hand, label: "Move picture", key: "Q", code: "KeyQ" },
  { id: "erase", icon: Eraser, label: "Erase (leaves cells white)", key: "W", code: "KeyW" },
  { id: "paint", icon: Pencil, label: "Paint", key: "E", code: "KeyE" },
  { id: "pick", icon: Pipette, label: "Pick colour", key: "R", code: "KeyR" },
  { id: "fill", icon: Palette, label: "Fill area", key: "F", code: "KeyF" },
] as const;
type Tool = (typeof TOOLS)[number]["id"];
const MAX_BRUSH = 5, MAX_ZOOM = 5;

// Large view of one colour-mystery picture; painting cells changes the puzzle, its key and its solution.
export function ColorCellEditor({ title, src, grid, edited, blackDone, shape, shapes, onShape, onChange, onReset, onClose }: { title: string; src: string; grid: ColorGrid; edited: boolean; blackDone?: boolean; shape?: Shape; shapes: ReactNode; onShape: (s?: Shape) => void; onChange: (g: ColorGrid) => void; onReset: () => void; onClose: () => void }) {
  const stroke = useRef<number[] | null>(null), last = useRef({ x: 0, y: 0 }), stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<keyof typeof VIEWS>("edit"), [tool, setTool] = useState<Tool>("paint"), [brush, setBrush] = useState(1), [zoom, setZoom] = useState(1);
  const [color, setColor] = useState(0), [past, setPast] = useState<ColorGrid[]>([]), [future, setFuture] = useState<ColorGrid[]>([]);
  const [live, setLive] = useState<number[] | null>(null); // cells while a stroke is being drawn
  const cells = live ?? grid.cells, span = gridSpan(grid), stats = colorStats({ ...grid, cells });

  const remember = () => { setPast([...past.slice(-99), grid]); setFuture([]); };
  const commit = (next: number[]) => { if (next.every((v, i) => v === grid.cells[i])) return; remember(); onChange({ ...grid, cells: next }); };
  const undo = () => { if (!past.length || stroke.current) return; setFuture([grid, ...future]); setPast(past.slice(0, -1)); onChange(past[past.length - 1]); };
  const redo = () => { if (!future.length || stroke.current) return; setPast([...past, grid]); setFuture(future.slice(1)); onChange(future[0]); };
  const reset = () => { remember(); onReset(); };
  const zoomTo = (z: number) => setZoom(Math.min(MAX_ZOOM, Math.max(1, z)));
  // The wheel zooms around the pointer: the spot under it stays put once the canvas has its new size.
  const anchor = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null);
  const zoomAt = (k: number, x: number, y: number) => {
    const b = stage.current!.querySelector("canvas")!.getBoundingClientRect();
    anchor.current = { fx: (x - b.left) / b.width, fy: (y - b.top) / b.height, x, y };
    setZoom(z => Math.min(MAX_ZOOM, Math.max(1, z * k)));
  };
  useLayoutEffect(() => {
    const a = anchor.current, b = stage.current?.querySelector("canvas")?.getBoundingClientRect(); anchor.current = null;
    if (a && b) stage.current!.scrollBy(b.left + a.fx * b.width - a.x, b.top + a.fy * b.height - a.y);
  }, [zoom]);
  const pick = (c: number) => { setColor(c); setTool(t => t === "fill" ? t : "paint"); };

  useCanvasKeys<Tool>({ tools: TOOLS, tool, setTool, setGrid: () => setView(v => v === "puzzle" ? "edit" : "puzzle"), undo, redo, pattern: { cells: grid.cells, width: grid.cols, height: grid.rows }, selection: null, setSelection: () => {}, floating: null, setFloating: () => {}, pasteFloating: () => {} });
  // Keys the cross stitch editor lacks: a colour by its code (letters with Shift, so they don't hit the tools), brush size, zoom.
  const onKey = (e: KeyboardEvent) => {
    // Undo and redo also work while a dropdown has focus (the shared keys skip every field).
    const z = e.key?.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && (z === "z" || z === "y")) { e.preventDefault(); e.stopPropagation(); if (z === "y" || e.shiftKey) redo(); else undo(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input,textarea,select")) return;
    const k = /^Digit\d$/.test(e.code) && !e.shiftKey ? e.code[5] : /^Key[A-Z]$/.test(e.code) && e.shiftKey ? e.code[3] : "", c = COLORS.findIndex(x => x.code === k);
    if (e.key === "[" || e.key === "]") setBrush(b => Math.min(MAX_BRUSH, Math.max(1, b + (e.key === "]" ? 1 : -1))));
    else if (e.key === "+" || e.key === "=" || e.key === "-") zoomTo(zoom * (e.key === "-" ? 1 / 1.25 : 1.25));
    else if (c >= 0) pick(c);
    else if (!k || !e.shiftKey) return; // a shifted letter without a colour must not switch tools either
    e.preventDefault(); e.stopPropagation();
  };
  const keys = useRef(onKey);
  useEffect(() => { keys.current = onKey; });
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener("keydown", f, true); return () => window.removeEventListener("keydown", f, true); }, []);

  const point = (e: PointerEvent<HTMLCanvasElement>) => { const b = e.currentTarget.getBoundingClientRect(); return { x: (e.clientX - b.left) / b.width * span.w, y: (e.clientY - b.top) / b.height * span.h }; };
  const paint = (at: { x: number; y: number }) => {
    const from = stroke.current!, v = tool === "erase" ? -1 : color, hit: number[] = [];
    if (brush === 1) { const i = cellAt(grid, at.x, at.y); if (i >= 0) hit.push(i); }
    else eachCell(grid, (i, x, y) => { if (reach(grid.shape, x - at.x, y - at.y) <= brush / 2) hit.push(i); });
    if (hit.every(i => from[i] === v)) return;
    const next = [...from]; hit.forEach(i => { next[i] = v; }); stroke.current = next; setLive(next);
  };
  const fill = (start: number) => {
    const from = grid.cells[start], next = [...grid.cells], around = neighbours(grid), todo = [start];
    if (from === color) return;
    while (todo.length) { const i = todo.pop()!; if (next[i] !== from) continue; next[i] = color; todo.push(...around[i]); }
    commit(next);
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button) return;
    const at = point(e), i = cellAt(grid, at.x, at.y);
    if (tool === "pick" || e.altKey) { if (i >= 0) pick(cells[i]); return; }
    if (tool === "fill") { if (i >= 0) fill(i); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "pan") { last.current = { x: e.clientX, y: e.clientY }; return; }
    stroke.current = grid.cells; last.current = at; paint(at);
  };
  // A fast drag reports points several cells apart: walk the line between them.
  const drag = (e: PointerEvent<HTMLCanvasElement>) => {
    if (tool === "pan" && e.buttons) { stage.current!.scrollBy(last.current.x - e.clientX, last.current.y - e.clientY); last.current = { x: e.clientX, y: e.clientY }; return; }
    if (!stroke.current) return;
    const a = last.current, b = point(e), steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / .3);
    for (let k = 1; k <= steps; k++) paint({ x: a.x + (b.x - a.x) * k / steps, y: a.y + (b.y - a.y) * k / steps });
    last.current = b;
  };
  const up = () => { const done = stroke.current; stroke.current = null; setLive(null); if (done) commit(done); };

  const swatch = (k: number) => {
    const c = k < 0 ? { code: "", name: "White (blank)", rgb: [255, 255, 255] } : COLORS[k], n = k < 0 ? cells.filter((v, i) => v < 0 && !isSpare(grid, i)).length : stats.counts[k];
    return <button key={k} type="button" aria-pressed={color === k} title={k < 0 ? undefined : `Key: ${k > 9 ? "Shift " : ""}${c.code}`} onClick={() => pick(k)} className={`flex items-center gap-2 rounded-control border p-1 text-left text-sm ${color === k ? "border-foreground bg-muted" : "border-transparent hover:bg-muted"}`}>
      <span className="grid size-6 shrink-0 place-items-center rounded border text-xs font-semibold" style={{ background: `rgb(${c.rgb.join()})`, color: c.rgb[0] * .3 + c.rgb[1] * .59 + c.rgb[2] * .11 < 130 ? "#fff" : "#000" }}>{c.code}</span>
      <span className="min-w-0 flex-1 truncate">{c.name}</span><span className="text-muted-foreground">{n || ""}</span>
    </button>;
  };
  const name = color < 0 ? "White" : COLORS[color].name, unused = COLORS.map((_, k) => k).filter(k => !stats.counts[k]);
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }} size="xl" title={title || "Picture"} description="Keys: Q move, W erase, E paint, R pick, F fill, G codes, [ ] brush size, mouse wheel or + − zoom, Shift + wheel moves sideways, 0–9 or Shift + letter for a colour. Changes save as you go."
    footer={<><Button variant="outline" size="sm" disabled={!edited} onClick={reset}>Reset to converted</Button><Button size="sm" onClick={onClose}>Done</Button></>}>
    <div className="mb-3 flex flex-wrap items-center gap-1">
      {TOOLS.map(t => <Button key={t.id} size="icon-sm" variant={tool === t.id ? "secondary" : "ghost"} aria-label={t.label} title={`${t.label} (${t.key})`} aria-keyshortcuts={t.key} aria-pressed={tool === t.id} onClick={() => setTool(t.id)}><t.icon /></Button>)}
      <Button size="icon-sm" variant={view === "puzzle" ? "secondary" : "ghost"} aria-label="Show codes" title="Codes on/off (G)" aria-keyshortcuts="G" aria-pressed={view === "puzzle"} onClick={() => setView(view === "puzzle" ? "edit" : "puzzle")}><GridTable /></Button>
      <Select width="auto" size="sm" aria-label="Brush size" title="Brush size ([ and ])" value={brush} onChange={e => setBrush(+e.target.value)}>{Array.from({ length: MAX_BRUSH }, (_, i) => <option key={i} value={i + 1}>{i + 1}×{i + 1}</option>)}</Select>
      <span className="mx-1.5 block h-5 w-px bg-border" />
      <Button size="icon-sm" variant="ghost" aria-label="Undo" title="Undo (Ctrl / Cmd Z)" disabled={!past.length} onClick={undo}><Undo /></Button>
      <Button size="icon-sm" variant="ghost" aria-label="Redo" title="Redo (Ctrl / Cmd Y or Shift Ctrl / Cmd Z)" disabled={!future.length} onClick={redo}><Redo /></Button>
      <span className="mx-1.5 block h-5 w-px bg-border" />
      <Button size="icon-sm" variant="ghost" aria-label="Zoom out" title="Zoom out (−)" disabled={zoom === 1} onClick={() => zoomTo(zoom / 1.25)}><Minus /></Button>
      <Button size="icon-sm" variant="ghost" aria-label="Zoom in" title="Zoom in (+)" disabled={zoom === MAX_ZOOM} onClick={() => zoomTo(zoom * 1.25)}><Plus /></Button>
      <div className="w-32"><Select size="sm" aria-label="Clean up" value="" onChange={e => { const v = e.target.value; if (v === "strays") commit(removeStrays(grid).cells); else if (v) commit(grid.cells.map(c => c === +v ? color : c)); }}>
        <option value="">Clean up…</option><option value="strays">Remove stray cells</option>
        {stats.used.filter(k => k !== color).map(k => <option key={k} value={k}>Replace all {COLORS[k].name} with {name}</option>)}
      </Select></div>
      <Select width="auto" size="sm" aria-label="Cell shape" title="Cell shape" value={shape ?? ""} onChange={e => { remember(); onShape((e.target.value || undefined) as Shape | undefined); }}>{shapes}</Select>
      <div className="ml-auto flex gap-1" role="group" aria-label="View">{(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map(v => <Button key={v} size="sm" variant={view === v ? "default" : "outline"} aria-pressed={view === v} onClick={() => setView(v)}>{VIEWS[v]}</Button>)}</div>
    </div>
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
      <div ref={stage} className="grid h-[64dvh] overflow-auto rounded-control bg-black p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {view === "source" ? <img src={src} alt="Original picture" className="m-auto max-h-full max-w-full" />
          : <GridCanvas grid={live ? { ...grid, cells: live } : grid} codes={view === "puzzle"} blackDone={blackDone} zoom={zoom} label={`${VIEWS[view]} of ${title}`} className={`m-auto touch-none ${tool === "pan" ? "cursor-grab" : "cursor-crosshair"}`} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onZoom={zoomAt} />}
      </div>
      <div className="grid max-h-[64dvh] content-start overflow-y-auto" aria-label="Colours">{[-1, ...stats.used].map(swatch)}<p className="px-1 pt-3 pb-1 text-sm text-muted-foreground">Not in this picture</p>{unused.map(swatch)}</div>
    </div>
  </Dialog>;
}

type CanvasProps = { grid: ColorGrid; codes: boolean; blackDone?: boolean; zoom: number; label: string; className: string; onZoom: (k: number, x: number, y: number) => void } & Record<"onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel", (e: PointerEvent<HTMLCanvasElement>) => void>;
// Its own component so it draws when it mounts: the dialog's portal mounts after the editor's effects have run.
function GridCanvas({ grid, codes, blackDone, zoom, label, onZoom, ...props }: CanvasProps) {
  const canvas = useRef<HTMLCanvasElement>(null), wheel = useRef(onZoom), span = useMemo(() => gridSpan(grid), [grid]);
  useEffect(() => { wheel.current = onZoom; });
  useEffect(() => { // Wheel or pinch zooms, also over the black around the picture; Shift + wheel scrolls. React's own wheel listener can't stop the page moving.
    const c = canvas.current!.parentElement!, f = (e: WheelEvent) => { if (e.shiftKey) return; e.preventDefault(); wheel.current(Math.exp(-e.deltaY / (e.ctrlKey ? 200 : 500)), e.clientX, e.clientY); };
    c.addEventListener("wheel", f, { passive: false }); return () => c.removeEventListener("wheel", f);
  }, []);
  useEffect(() => {
    const c = canvas.current!, width = Math.round(1000 * Math.min(3, Math.max(1, zoom))), pitch = width / span.w;
    c.width = width; c.height = Math.round(span.h * pitch);
    paintGrid(c.getContext("2d")!, grid, pitch, { reveal: codes ? 2 : 0, blackDone });
  }, [grid, codes, blackDone, zoom, span]);
  return <canvas ref={canvas} role="img" aria-label={label} style={{ height: `calc((64dvh - 24px) * ${zoom})`, aspectRatio: `${span.w} / ${span.h}`, maxWidth: "none" }} {...props} />;
}
