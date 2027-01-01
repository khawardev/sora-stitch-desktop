"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { FlipV as CaretsToAxisDashedHorizontal, FlipH as CaretsToAxisDashedVertical, FitView as Maximize, Minus } from "@/components/ui/icons";
import { Check, Close as X, Lock, Plus, Spinner as LoaderCircle } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { chartHex, getStitchStyle, subscribeStitchStyle } from "@/lib/stitch-texture";
import { brushArea, createBlockImage, drawViewport, paintBlockCell, type CanvasBackground, type ViewMode } from "@/lib/render";
import { clearRect, copyRect, normalizeRect, scaleClip, type Floating, type Rect } from "@/lib/selection";
import type { Pattern, Thread } from "@/lib/types";
import { ThreadPicker } from "./thread-picker";

export type Tool = "pan" | "paint" | "erase" | "pick" | "select" | "text";

type Props = {
  disabled?: boolean;
  pattern: Pattern;
  mode: ViewMode;
  grid: boolean;
  background: CanvasBackground;
  tool: Tool;
  color: number;
  // Paint and erase cover a brush × brush square of stitches.
  brush?: number;
  // Changing this re-fits the chart to the stage (new pattern, new size).
  fitKey: string | number;
  onCommit: (cells: number[]) => void;
  onPick: (color: number) => void;
  // Select tool: drag to select; drag the selection to move a copy of it; the popup flips and pastes.
  selection?: Rect | null;
  onSelect?: (rect: Rect | null) => void;
  floating?: Floating | null;
  onFloatingChange?: (floating: Floating | null) => void;
  onFlip?: (axis: "horizontal" | "vertical") => void;
  // Lifts the selection as a resizable copy, or resizes the floating copy, by `step` (e.g. −0.05 = 5% smaller).
  onResize?: (step: number) => void;
  onPasteFloating?: () => void;
  // Recolours one colour inside the selection only.
  onRecolorSelection?: (from: number, thread: Thread) => void;
  // Safe areas (in squares), outlined and numbered on the chart; the popup can protect the selection as another one.
  safeAreas?: Rect[];
  onProtectSelection?: () => void;
  // Works the selection as half stitches (true) or full crosses (false).
  onStitchType?: (half: boolean) => void;
};

const PAD = 28;
const HANDLE = 12; // px, resize handle on a resizable copy
const inside = (r: { x: number; y: number; w: number; h: number }, x: number, y: number) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
function outline(ctx: CanvasRenderingContext2D, o: { x: number; y: number }, cell: number, r: Rect, colour: string) {
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(o.x + r.x * cell, o.y + r.y * cell, r.w * cell, r.h * cell);
  ctx.restore();
}
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 60;
// Whole-pixel cells (quarter steps when tiny) keep stitch edges crisp.
const snapZoom = (z: number) => {
  const v = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
  return v >= 4 ? Math.round(v) : Math.max(MIN_ZOOM, Math.round(v * 4) / 4);
};

// Draws only what is on screen. Pan and zoom live in refs and redraw on the next animation frame, so moving around a
// large chart never re-renders React or reallocates a chart-sized canvas.
export function StitchCanvas({ disabled = false, pattern, mode, grid, background, tool, color, brush = 1, fitKey, onCommit, onPick, selection = null, onSelect, floating = null, onFloatingChange, onFlip, onResize, onPasteFloating, onRecolorSelection, safeAreas = [], onProtectSelection, onStitchType }: Props) {
  // The colours inside the selection, most used first, and the one being replaced.
  // Redraws when the stitch style (gaps / solid) is switched anywhere.
  const stitchStyle = useSyncExternalStore(subscribeStitchStyle, getStitchStyle, () => "solid" as const);
  const [rendered, setRendered] = useState<{ pattern: Pattern; mode: ViewMode; grid: boolean; background: CanvasBackground } | null>(null);
  const rendering = !rendered || rendered.pattern !== pattern || rendered.mode !== mode || rendered.grid !== grid || rendered.background !== background;
  const [recolor, setRecolor] = useState<number | null>(null);
  const selectionColours = useMemo(() => {
    if (!selection) return [];
    const counts = new Map<number, number>();
    for (let y = selection.y; y < selection.y + selection.h; y++) for (let x = selection.x; x < selection.x + selection.w; x++) {
      const c = pattern.cells[y * pattern.width + x];
      if (c >= 0) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([index, count]) => ({ index, count }));
  }, [selection, pattern]);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);
  const view = useRef({ zoom: 14, raw: 14, panX: 0, panY: 0, width: 0, height: 0, dpr: 1 });
  const stroke = useRef<number[] | null>(null);
  const last = useRef<number | null>(null);
  // Shift locks a stroke to the row or column it first moves along; releasing Shift frees it.
  const lineLock = useRef<{ anchor: number; axis: "x" | "y" | null } | null>(null);
  const hover = useRef<number | null>(null);
  const block = useRef<HTMLCanvasElement | null>(null);
  const frame = useRef(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ kind: "pan" | "pinch"; x: number; y: number; panX: number; panY: number; dist: number; zoom: number } | null>(null);
  const latest = useRef({ pattern, mode, grid, background, tool, color, brush, onCommit, onPick, selection, onSelect, floating, onFloatingChange, safeAreas });
  useLayoutEffect(() => { latest.current = { pattern, mode, grid, background, tool, color, brush, onCommit, onPick, selection, onSelect, floating, onFloatingChange, safeAreas }; });
  // The corner where a selection drag started, and the rectangle while dragging.
  const selectStart = useRef<{ x: number; y: number } | null>(null);
  const dragRect = useRef<Rect | null>(null);
  // A copy being dragged, with the square of it that is under the pointer.
  const dragFloat = useRef<(Floating & { gx: number; gy: number; resize?: boolean }) | null>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [zoomLabel, setZoomLabel] = useState(14);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  const [cursor, setCursorState] = useState<number | null>(null);
  const cursorRef = useRef<number | null>(null);
  const setCursor = (i: number | null) => { cursorRef.current = i; setCursorState(i); };

  const origin = useCallback(() => {
    const v = view.current, p = latest.current.pattern;
    return { x: v.width / 2 + v.panX - (p.width * v.zoom) / 2, y: v.height / 2 + v.panY - (p.height * v.zoom) / 2 };
  }, []);

  const draw = useCallback(() => {
    frame.current = 0;
    const canvas = canvasRef.current, v = view.current, { pattern: p, mode: m, grid: g, background: bg } = latest.current;
    if (!canvas || !v.width || !block.current) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;
    const o = origin();
    const { tool: t, selection: sel, brush: b } = latest.current;
    const float = t === "select" || t === "text" ? dragFloat.current ?? latest.current.floating : null;
    // A resized copy's original spot shows empty until it is pasted (or cancelled).
    drawViewport(ctx, p, float?.cut ? clearRect(p.cells, p.width, float.cut) : stroke.current ?? p.cells, { cell: v.zoom, x: o.x, y: o.y, width: v.width, height: v.height }, m, g, v.dpr, block.current, t === "select" || t === "text" ? null : hover.current ?? cursorRef.current, bg, t === "paint" || t === "erase" ? b : 1);
    // The chart size picked in Size (frame/hoop): anything stitched outside it grows the exported chart and its PDF
    // size, so the editing margin around it is shaded.
    if (p.canvas) {
      const c = p.canvas, z = v.zoom, x0 = o.x + c.left * z, y0 = o.y + c.top * z, x1 = x0 + c.width * z, y1 = y0 + c.height * z, W = o.x + p.width * z, H = o.y + p.height * z;
      ctx.save(); ctx.fillStyle = "rgba(100,100,100,0.18)";
      ctx.fillRect(o.x, o.y, p.width * z, y0 - o.y); ctx.fillRect(o.x, y1, p.width * z, H - y1);
      ctx.fillRect(o.x, y0, x0 - o.x, y1 - y0); ctx.fillRect(x1, y0, W - x1, y1 - y0); ctx.restore();
      outline(ctx, o, z, { x: c.left, y: c.top, w: c.width, h: c.height }, "#64748b");
    }
    latest.current.safeAreas.forEach((r, i) => {
      outline(ctx, o, v.zoom, r, "#15803d");
      ctx.save(); ctx.font = "600 12px Manrope, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; const label = `Safe ${i + 1}`, w = ctx.measureText(label).width + 8;
      ctx.fillStyle = "#15803d"; ctx.fillRect(o.x + r.x * v.zoom, o.y + r.y * v.zoom - 17, w, 17); ctx.fillStyle = "#fff"; ctx.fillText(label, o.x + r.x * v.zoom + 4, o.y + r.y * v.zoom - 4); ctx.restore();
    });
    const rect = t === "select" ? dragRect.current ?? sel : null;
    if (rect) outline(ctx, o, v.zoom, rect, "#1d4ed8");
    if (float) {
      ctx.globalAlpha = 0.85;
      for (let y = 0; y < float.clip.h; y++) for (let x = 0; x < float.clip.w; x++) {
        const c = float.clip.cells[y * float.clip.w + x], tx = float.left + x, ty = float.top + y;
        if (tx < 0 || ty < 0 || tx >= p.width || ty >= p.height) continue;
        if (c < 0 && float.overlay) continue;
        ctx.fillStyle = c >= 0 ? chartHex(p.palette[c]) : "#ffffff";
        ctx.fillRect(o.x + tx * v.zoom, o.y + ty * v.zoom, v.zoom, v.zoom);
      }
      ctx.globalAlpha = 1;
      outline(ctx, o, v.zoom, { x: float.left, y: float.top, w: float.clip.w, h: float.clip.h }, "#c2410c");
      // Resize handle: drag the bottom-right corner to scale a resizable copy.
      if (float.source) { ctx.fillStyle = "#c2410c"; ctx.fillRect(o.x + (float.left + float.clip.w) * v.zoom - HANDLE / 2, o.y + (float.top + float.clip.h) * v.zoom - HANDLE / 2, HANDLE, HANDLE); ctx.fillStyle = "#fff"; ctx.fillRect(o.x + (float.left + float.clip.w) * v.zoom - 2, o.y + (float.top + float.clip.h) * v.zoom - 2, 4, 4); }
    }
    // The popup sits under the copy (or the selection), above it when there is no room below. It hides while dragging.
    const popup = popupRef.current, target = float ? { x: float.left, y: float.top, w: float.clip.w, h: float.clip.h } : rect;
    if (popup) {
      if (!target || dragFloat.current || dragRect.current) { popup.style.visibility = "hidden"; }
      else {
        const pw = popup.offsetWidth, ph = popup.offsetHeight;
        let x = o.x + (target.x + target.w / 2) * v.zoom - pw / 2, y = o.y + (target.y + target.h) * v.zoom + 10;
        if (y + ph > v.height - 8) y = o.y + target.y * v.zoom - ph - 10;
        x = Math.max(8, Math.min(v.width - pw - 8, x));
        y = Math.max(8, Math.min(v.height - ph - 8, y));
        popup.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
        popup.style.visibility = "visible";
      }
    }
  }, [origin]);

  const requestDraw = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(draw);
  }, [draw]);

  const setZoom = useCallback((next: number, anchor?: { x: number; y: number }) => {
    const v = view.current;
    v.raw = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next));
    const z = snapZoom(v.raw);
    if (z !== v.zoom) {
      // Keep the stitch under the anchor (relative to the stage centre) fixed while zooming.
      const ax = anchor?.x ?? 0, ay = anchor?.y ?? 0, f = z / v.zoom;
      v.panX = Math.round(ax - (ax - v.panX) * f);
      v.panY = Math.round(ay - (ay - v.panY) * f);
      v.zoom = z;
      setZoomLabel(z);
    }
    requestDraw();
  }, [requestDraw]);

  const fit = useCallback(() => {
    const v = view.current, p = latest.current.pattern;
    if (!v.width) return;
    const fitZoom = Math.min(22, Math.max(MIN_ZOOM, Math.min((v.width - PAD * 2 - 48) / p.width, (v.height - PAD * 2 - 48) / p.height)));
    const z = fitZoom >= 4 ? Math.floor(fitZoom) : Math.max(MIN_ZOOM, Math.floor(fitZoom * 4) / 4);
    Object.assign(v, { zoom: z, raw: z, panX: 0, panY: 0 });
    setZoomLabel(z);
    requestDraw();
  }, [requestDraw]);

  // Size the backing store to the stage, at screen density.
  useEffect(() => {
    const stage = stageRef.current, canvas = canvasRef.current;
    if (!stage || !canvas) return;
    let first = true;
    const observer = new ResizeObserver(() => {
      const rect = stage.getBoundingClientRect(), v = view.current;
      v.width = Math.max(1, Math.round(rect.width));
      v.height = Math.max(1, Math.round(rect.height));
      v.dpr = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = Math.round(v.width * v.dpr);
      canvas.height = Math.round(v.height * v.dpr);
      canvas.style.width = `${v.width}px`;
      canvas.style.height = `${v.height}px`;
      if (first) { first = false; fit(); } else draw();
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [fit, draw]);

  useEffect(() => { fit(); }, [fitKey, fit]);

  // Give the browser a paint before expensive bitmap/preview work, so the
  // processing indicator is visible while a large chart is being redrawn.
  useEffect(() => {
    let paintFrame = 0;
    let workFrame = 0;
    paintFrame = requestAnimationFrame(() => {
      workFrame = requestAnimationFrame(() => {
        try {
          block.current = createBlockImage(pattern);
          draw();
        } finally {
          setRendered({ pattern, mode, grid, background });
        }
      });
    });
    return () => { cancelAnimationFrame(paintFrame); cancelAnimationFrame(workFrame); };
  }, [pattern, mode, grid, background, stitchStyle, draw]);
  useEffect(() => { requestDraw(); }, [cursor, tool, selection, floating, safeAreas, requestDraw]);
  useEffect(() => () => { cancelAnimationFrame(frame.current); frame.current = 0; }, []);

  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.closest("input,textarea,select,[contenteditable=true]") !== null);
    const down = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (e.code === "Space") { if (stageRef.current?.matches(":hover") || document.activeElement === canvasRef.current) e.preventDefault(); setSpaceHeld(true); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") { setSpaceHeld(false); } };
    const blur = () => { setSpaceHeld(false); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = stage.getBoundingClientRect(), v = view.current;
      // Trackpad two-finger scroll pans; pinch (ctrlKey) and mouse wheels zoom.
      if (!e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaX) > 0 && Math.abs(e.deltaY) < 40) {
        v.panX -= e.deltaX; v.panY -= e.deltaY; requestDraw(); return;
      }
      const scale = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : e.deltaMode ? 0.04 : 0.0018));
      setZoom(v.raw * scale, { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 });
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [setZoom, requestDraw]);

  function cellAt(clientX: number, clientY: number): number | null {
    const canvas = canvasRef.current, p = latest.current.pattern;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect(), o = origin(), z = view.current.zoom;
    const x = Math.floor((clientX - rect.left - o.x) / z), y = Math.floor((clientY - rect.top - o.y) / z);
    return x >= 0 && y >= 0 && x < p.width && y < p.height ? y * p.width + x : null;
  }

  // The square under the pointer, even outside the chart (a dragged copy can hang over the edge).
  function squareAt(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect(), o = origin(), z = view.current.zoom;
    return { x: Math.floor((clientX - rect.left - o.x) / z), y: Math.floor((clientY - rect.top - o.y) / z) };
  }

  function showReadout(index: number | null) {
    const el = readoutRef.current, p = latest.current.pattern;
    if (!el) return;
    if (index === null) { el.textContent = ""; return; }
    const c = (stroke.current ?? p.cells)[index];
    el.textContent = `Row ${Math.floor(index / p.width) + 1} · Col ${(index % p.width) + 1}${c >= 0 ? ` · DMC ${p.palette[c].code}` : ""}`;
  }

  function paintTo(index: number) {
    const cells = stroke.current, p = latest.current.pattern;
    if (!cells || !block.current) return;
    const value = latest.current.tool === "erase" ? -1 : latest.current.color;
    const prev = last.current ?? index;
    const x0 = prev % p.width, y0 = Math.floor(prev / p.width), x1 = index % p.width, y1 = Math.floor(index / p.width);
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let n = 0; n <= steps; n++) {
      const t = steps ? n / steps : 0;
      const a = brushArea(p, Math.round(y0 + (y1 - y0) * t) * p.width + Math.round(x0 + (x1 - x0) * t), latest.current.brush);
      for (let y = a.y0; y <= a.y1; y++) for (let x = a.x0; x <= a.x1; x++) {
        const i = y * p.width + x;
        if (cells[i] !== value) { cells[i] = value; paintBlockCell(block.current, p, i, value); }
      }
    }
    last.current = index;
    requestDraw();
  }

  function lockToLine(index: number, shift: boolean) {
    if (!shift) { lineLock.current = null; return index; }
    const w = latest.current.pattern.width, lock = (lineLock.current ??= { anchor: last.current ?? index, axis: null });
    const ax = lock.anchor % w, ay = Math.floor(lock.anchor / w), x = index % w, y = Math.floor(index / w);
    if (!lock.axis) {
      if (x === ax && y === ay) return index;
      lock.axis = Math.abs(x - ax) >= Math.abs(y - ay) ? "x" : "y";
    }
    return lock.axis === "x" ? ay * w + x : y * w + ax;
  }

  function finishStroke() {
    lineLock.current = null;
    const cells = stroke.current, p = latest.current.pattern;
    stroke.current = null;
    last.current = null;
    if (cells && cells.some((c, i) => c !== p.cells[i])) latest.current.onCommit(cells);
    else if (cells) { block.current = createBlockImage(p); requestDraw(); }
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const stage = stageRef.current;
    if (!stage || (e.target as HTMLElement).closest("[data-canvas-ui]")) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.setPointerCapture(e.pointerId);
    const v = view.current;
    if (pointers.current.size === 2) {
      // Second finger: cancel any stroke and start pinch-zooming.
      if (stroke.current) { stroke.current = null; last.current = null; block.current = createBlockImage(latest.current.pattern); }
      const [a, b] = [...pointers.current.values()];
      gesture.current = { kind: "pinch", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, panX: v.panX, panY: v.panY, dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: v.raw };
      return;
    }
    const t = latest.current.tool;
    if (t === "pan" || spaceHeld || e.button === 1) {
      e.preventDefault();
      gesture.current = { kind: "pan", x: e.clientX, y: e.clientY, panX: v.panX, panY: v.panY, dist: 0, zoom: v.raw };
      setPanning(true);
      return;
    }
    if (e.button !== 0) return;
    if (t === "select") { startSelectGesture(e.clientX, e.clientY); return; }
    if (t === "text") { grabFloating(e.clientX, e.clientY); return; }
    const i = cellAt(e.clientX, e.clientY);
    if (i === null) return;
    canvasRef.current?.focus({ preventScroll: true });
    const p = latest.current.pattern;
    if (t === "pick") { if (p.cells[i] >= 0) latest.current.onPick(p.cells[i]); return; }
    stroke.current = [...p.cells];
    lineLock.current = null;
    last.current = i;
    paintTo(i);
  }

  // Picks up the floating copy (or placed text) when the pointer is on it, to drag it into place.
  function grabFloating(clientX: number, clientY: number) {
    const at = squareAt(clientX, clientY), float = latest.current.floating;
    if (!at || !float) return;
    canvasRef.current?.focus({ preventScroll: true });
    if (float.source) {
      const o = origin(), rect = canvasRef.current!.getBoundingClientRect(), z = view.current.zoom;
      const hx = rect.left + o.x + (float.left + float.clip.w) * z, hy = rect.top + o.y + (float.top + float.clip.h) * z;
      if (Math.abs(clientX - hx) <= HANDLE && Math.abs(clientY - hy) <= HANDLE) { dragFloat.current = { ...float, gx: 0, gy: 0, resize: true }; return; }
    }
    if (inside({ x: float.left, y: float.top, w: float.clip.w, h: float.clip.h }, at.x, at.y)) dragFloat.current = { ...float, gx: at.x - float.left, gy: at.y - float.top };
  }

  // Pointer down with the Select tool: grab the floating copy, grab the selection (which lifts a copy of it),
  // or start a new selection. While a copy floats, clicks elsewhere do nothing until it is pasted or cancelled.
  function startSelectGesture(clientX: number, clientY: number) {
    const at = squareAt(clientX, clientY), p = latest.current.pattern, sel = latest.current.selection, float = latest.current.floating;
    if (!at) return;
    canvasRef.current?.focus({ preventScroll: true });
    if (float) { grabFloating(clientX, clientY); return; }
    if (sel && inside(sel, at.x, at.y)) {
      dragFloat.current = { clip: copyRect(p.cells, p.width, sel), left: sel.x, top: sel.y, gx: at.x - sel.x, gy: at.y - sel.y };
      requestDraw();
      return;
    }
    if (at.x < 0 || at.y < 0 || at.x >= p.width || at.y >= p.height) { latest.current.onSelect?.(null); return; }
    selectStart.current = at;
    dragRect.current = normalizeRect(at.x, at.y, at.x, at.y);
    requestDraw();
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current, v = view.current;
    if (g?.kind === "pan") {
      v.panX = g.panX + e.clientX - g.x; v.panY = g.panY + e.clientY - g.y; requestDraw(); return;
    }
    if (g?.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()], rect = stageRef.current!.getBoundingClientRect();
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      v.panX = g.panX + mx - g.x; v.panY = g.panY + my - g.y;
      setZoom(g.zoom * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, g.dist), { x: mx - rect.left - rect.width / 2, y: my - rect.top - rect.height / 2 });
      return;
    }
    const i = cellAt(e.clientX, e.clientY);
    if (i !== hover.current) {
      hover.current = latest.current.tool === "pan" ? null : i;
      showReadout(i);
      if (latest.current.tool !== "pan") requestDraw();
    }
    if (stroke.current && i !== null) paintTo(lockToLine(i, e.shiftKey));
    if (selectStart.current || dragFloat.current) {
      const at = squareAt(e.clientX, e.clientY), p = latest.current.pattern;
      if (at && selectStart.current) {
        const a = selectStart.current;
        dragRect.current = normalizeRect(a.x, a.y, Math.max(0, Math.min(p.width - 1, at.x)), Math.max(0, Math.min(p.height - 1, at.y)));
      }
      const d = dragFloat.current;
      if (at && d?.resize && d.source) {
        // Scale so the corner follows the pointer, keeping the copy's proportions and top-left corner.
        const scale = Math.round(Math.max(0.1, Math.min(3, Math.max((at.x - d.left + 1) / d.source.w, (at.y - d.top + 1) / d.source.h))) * 100) / 100;
        if (scale !== d.scale) Object.assign(d, { scale, clip: scaleClip(d.source, scale) });
      } else if (at && d) Object.assign(d, { left: at.x - d.gx, top: at.y - d.gy });
      requestDraw();
    }
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
    try { stageRef.current?.releasePointerCapture(e.pointerId); } catch {}
    if (gesture.current) {
      if (pointers.current.size === 0) { gesture.current = null; setPanning(false); }
      return;
    }
    if (selectStart.current) {
      latest.current.onSelect?.(dragRect.current);
      selectStart.current = null;
      dragRect.current = null;
      return;
    }
    if (dragFloat.current) {
      const { clip, left, top, overlay, source, scale, cut } = dragFloat.current;
      dragFloat.current = null;
      latest.current.onFloatingChange?.({ clip, left, top, overlay, source, scale, cut });
      return;
    }
    finishStroke();
  }

  function onPointerLeave() {
    if (hover.current !== null) { hover.current = null; showReadout(null); requestDraw(); }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLCanvasElement>) {
    const p = pattern;
    if (e.key === "+" || e.key === "=") { e.preventDefault(); setZoom(view.current.zoom >= 4 ? view.current.zoom + 1 : view.current.zoom + 0.25); return; }
    if (e.key === "-" || e.key === "_") { e.preventDefault(); setZoom(view.current.zoom > 4 ? view.current.zoom - 1 : view.current.zoom - 0.25); return; }
    if (e.key === "0") { e.preventDefault(); fit(); return; }
    const i = cursor ?? Math.floor(p.height / 2) * p.width + Math.floor(p.width / 2);
    const x = i % p.width, y = Math.floor(i / p.width);
    const offsets: Record<string, number> = {
      ArrowLeft: x > 0 ? -1 : 0,
      ArrowRight: x < p.width - 1 ? 1 : 0,
      ArrowUp: y > 0 ? -p.width : 0,
      ArrowDown: y < p.height - 1 ? p.width : 0,
    };
    if (e.key in offsets) {
      e.preventDefault();
      if (tool === "pan") {
        const v = view.current;
        v.panX += e.key === "ArrowLeft" ? 24 : e.key === "ArrowRight" ? -24 : 0;
        v.panY += e.key === "ArrowUp" ? 24 : e.key === "ArrowDown" ? -24 : 0;
        requestDraw();
        return;
      }
      setCursor(i + offsets[e.key]);
      showReadout(i + offsets[e.key]);
    }
    if (e.key === "Enter" && tool !== "pan" && tool !== "select") {
      e.preventDefault();
      if (tool === "pick") { if (p.cells[i] >= 0) onPick(p.cells[i]); }
      else {
        const cells = [...p.cells];
        const a = brushArea(p, i, brush);
        for (let y = a.y0; y <= a.y1; y++) for (let x = a.x0; x <= a.x1; x++) cells[y * p.width + x] = tool === "erase" ? -1 : color;
        onCommit(cells);
      }
      setCursor(i);
    }
  }

  const activeCursor = panning ? "grabbing" : spaceHeld || tool === "pan" ? "grab" : tool === "pick" ? "copy" : (tool === "select" && (floating || selection)) || (tool === "text" && floating) ? "move" : "crosshair";
  const zoomStep = (dir: 1 | -1) => setZoom(view.current.zoom >= (dir > 0 ? 4 : 5) ? view.current.zoom + dir : view.current.zoom + dir * 0.25);

  return (
    <div
      ref={stageRef}
      className="relative flex h-[55svh] min-h-[440px] flex-1 touch-none items-center justify-center overflow-hidden rounded-panel bg-card shadow-panel select-none lg:h-auto lg:min-h-0 [&>canvas]:absolute [&>canvas]:inset-0 [&>canvas]:block [&>canvas]:touch-none"
      style={{ cursor: disabled || rendering ? "wait" : activeCursor }}
      aria-busy={disabled || rendering}
      onPointerDown={disabled || rendering ? undefined : onPointerDown}
      onPointerMove={disabled || rendering ? undefined : onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
    >
      <canvas
        inert={disabled || rendering}
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-label={`Stitch editor, ${pattern.width} columns and ${pattern.height} rows. Move mode: drag to pan. Select Paint to edit stitches; scroll wheel to zoom.`}
        aria-describedby="canvas-keyboard-help"
        onKeyDown={onKeyDown}
      />
      {rendering && !disabled ? (
        <div className="pointer-events-none absolute top-14 right-3 z-40 flex max-w-[calc(100%-24px)] items-center gap-2 text-sm font-semibold text-primary [&_button]:pointer-events-auto top-3!" role="status" aria-live="polite" data-canvas-ui onPointerDown={event => event.stopPropagation()}>
          <LoaderCircle className="animate-spin" size={20} />
          <span>Updating canvas…</span>
        </div>
      ) : null}
      <span className="pointer-events-none absolute bottom-2.5 left-3 rounded-sm bg-card/85 px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums empty:hidden" ref={readoutRef} aria-hidden="true" />
      {(tool === "select" && (floating || selection)) || (tool === "text" && floating) ? (
        <div ref={popupRef} data-canvas-ui className="invisible absolute left-0 top-0 z-10 flex max-w-[min(420px,calc(100%-16px))] flex-col gap-1 rounded-xl border border-border bg-background p-1 shadow-lg" role="toolbar" aria-label={floating ? "Place the copy" : "Selection"}>
          <div className="flex items-center gap-1">
          {floating ? (
            <>
              <Button size="sm" onClick={onPasteFloating} title="Paste here (⌘V / Ctrl+V or Enter)"><Check />Paste</Button>
              <Button variant="ghost" size="icon-sm" onClick={() => onFlip?.("horizontal")} aria-label="Flip left to right" title="Flip left to right"><CaretsToAxisDashedVertical /></Button>
              <Button variant="ghost" size="icon-sm" onClick={() => onFlip?.("vertical")} aria-label="Flip top to bottom" title="Flip top to bottom"><CaretsToAxisDashedHorizontal /></Button>
              {floating.source && onResize ? (
                <>
                  <Button variant="ghost" size="icon-sm" onClick={() => onResize(-0.05)} disabled={(floating.scale ?? 1) <= 0.1} aria-label="Smaller" title="5% smaller"><Minus size={16} /></Button>
                  <span className="min-w-14 text-center text-xs font-medium tabular-nums text-muted-foreground" title={`${floating.clip.w} × ${floating.clip.h} squares`}>{Math.round((floating.scale ?? 1) * 100)}%</span>
                  <Button variant="ghost" size="icon-sm" onClick={() => onResize(0.05)} disabled={(floating.scale ?? 1) >= 3} aria-label="Larger" title="5% larger"><Plus size={16} /></Button>
                </>
              ) : null}
              <Button variant="ghost" size="icon-sm" onClick={() => onFloatingChange?.(null)} aria-label="Cancel" title="Cancel (Esc)"><X /></Button>
            </>
          ) : (
            <>
              <span className="px-2 text-base text-muted-foreground" title="Or press ⌘C / Ctrl+C, then ⌘V / Ctrl+V">Drag to copy</span>
              <Button variant="ghost" size="sm" onClick={() => onFlip?.("horizontal")} title="Copy and flip left to right"><CaretsToAxisDashedVertical />Flip</Button>
              <Button variant="ghost" size="icon-sm" onClick={() => onFlip?.("vertical")} aria-label="Copy and flip top to bottom" title="Copy and flip top to bottom"><CaretsToAxisDashedHorizontal /></Button>
              {onResize ? <Button variant="ghost" size="sm" onClick={() => onResize(-0.1)} title="Shrink or grow the selected design (leaves room for text)">Resize</Button> : null}
              {onProtectSelection ? <Button variant="ghost" size="sm" onClick={onProtectSelection} title="Keep this area's outline detail when the Outline detail slider moves"><Lock />Safe area</Button> : null}
              {onStitchType ? <Button variant="ghost" size="sm" onClick={() => onStitchType(true)} title="Work the selection in half stitches (background depth)">Half</Button> : null}
              {onStitchType ? <Button variant="ghost" size="sm" onClick={() => onStitchType(false)} title="Work the selection in full cross stitches">Full</Button> : null}
              <Button variant="ghost" size="icon-sm" onClick={() => onSelect?.(null)} aria-label="Clear selection" title="Clear selection (Esc)"><X /></Button>
            </>
          )}
          </div>
          {!floating && selectionColours.length && onRecolorSelection ? (
            <div className="flex flex-wrap items-center gap-1 border-t border-border px-1 pt-1" aria-label="Colours in the selection">
              {selectionColours.map(({ index, count }) => {
                const thread = pattern.palette[index];
                return (
                  <button key={index} type="button" onClick={() => setRecolor(recolor === index ? null : index)} aria-pressed={recolor === index}
                    className={`size-7 rounded-md border ${recolor === index ? "border-primary ring-2 ring-ring" : "border-border"}`} style={{ backgroundColor: thread.hex }}
                    title={`DMC ${thread.code} ${thread.name} · ${count} in selection. Click to change.`} aria-label={`Change DMC ${thread.code} in the selection`} />
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
      {tool === "select" && selection && !floating && recolor !== null && selectionColours.some(c => c.index === recolor) && onRecolorSelection ? (
        <div data-canvas-ui className="absolute left-3 top-3 z-20">
          <ThreadPicker current={pattern.palette[recolor]} used={pattern.palette} help="Changes this colour inside the selection only. Undo restores it."
            onChoose={thread => { onRecolorSelection(recolor, thread); setRecolor(null); }} onClose={() => setRecolor(null)} />
        </div>
      ) : null}
      <div className="absolute right-3 bottom-2.5 flex items-center gap-0.5 rounded-control border bg-card p-0.5 shadow-lift [&_button]:grid [&_button]:size-7 [&_button]:cursor-pointer [&_button]:place-items-center [&_button]:rounded-sm [&_button:hover]:bg-muted [&_span]:min-w-11 [&_span]:text-center [&_span]:text-xs [&_span]:font-medium [&_span]:text-muted-foreground [&_span]:tabular-nums" data-canvas-ui role="group" aria-label="Zoom">
        <button type="button" onClick={() => zoomStep(-1)} aria-label="Zoom out" title="Zoom out (−)"><Minus size={15} /></button>
        <span aria-live="polite">{Math.round(zoomLabel * 100 / 14)}%</span>
        <button type="button" onClick={() => zoomStep(1)} aria-label="Zoom in" title="Zoom in (+)"><Plus size={15} /></button>
        <button type="button" onClick={fit} aria-label="Fit chart to view" title="Fit to view (0)"><Maximize size={14} /></button>
      </div>
      <span className="sr-only" id="canvas-keyboard-help">
        In Move mode, drag or use arrow keys to pan. Select Paint or Erase to edit; Enter applies the selected editing tool. Hold Space and drag to pan in any tool. Scroll wheel or plus and minus keys zoom; 0 fits the chart.
      </span>
    </div>
  );
}
