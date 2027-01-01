"use client";

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { besideSelection, copyRect, type Clip, type Floating, type Rect } from "@/lib/selection";

type Editor<T extends string> = {
  tools: readonly { id: T; code: string }[];
  setTool: (tool: T) => void;
  tool: T;
  setGrid: Dispatch<SetStateAction<boolean>>;
  undo: () => void;
  redo: () => void;
  pattern: { cells: number[]; width: number; height: number };
  selection: Rect | null;
  setSelection: (r: Rect | null) => void;
  floating: Floating | null;
  setFloating: (f: Floating | null) => void;
  pasteFloating: () => void;
};

// The cross stitch editor's keyboard, for the tapestry and filet canvases: Q W E R T tools (physical keys, any layout),
// G grid, Ctrl/Cmd Z undo (Shift or Y redo), Ctrl/Cmd C copies the selection, Ctrl/Cmd V floats the copy then pastes it
// (Enter pastes too), Escape drops the copy, then the selection. Ignored while typing in a field.
export function useCanvasKeys<T extends string>(editor: Editor<T>) {
  const live = useRef(editor), clipboard = useRef<{ clip: Clip; source: Rect } | null>(null);
  useEffect(() => { live.current = editor; });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement).closest("input,textarea,select,[contenteditable=true]")) return;
      const ed = live.current, k = e.key?.toLowerCase(), mod = e.metaKey || e.ctrlKey, plain = !e.shiftKey && !e.altKey;
      if (mod && (k === "z" || k === "y")) { e.preventDefault(); if (k === "y" || e.shiftKey) ed.redo(); else ed.undo(); return; }
      if (mod && plain && k === "c" && !window.getSelection()?.toString()) {
        const f = ed.floating, src = f ? { x: f.left, y: f.top, w: f.clip.w, h: f.clip.h } : ed.selection;
        if (ed.tool !== "select" || !src) return;
        clipboard.current = { clip: f ? f.clip : copyRect(ed.pattern.cells, ed.pattern.width, src), source: src };
        e.preventDefault(); return;
      }
      if (mod && plain && k === "v") {
        if (ed.floating) { e.preventDefault(); ed.pasteFloating(); return; }
        const c = clipboard.current;
        if (!c) return;
        e.preventDefault();
        ed.setTool("select" as T);
        ed.setFloating({ clip: c.clip, ...besideSelection({ ...(ed.selection ?? c.source), w: c.clip.w, h: c.clip.h }, "horizontal", ed.pattern.width, ed.pattern.height) });
        return;
      }
      if (e.key === "Enter" && ed.floating) { e.preventDefault(); ed.pasteFloating(); return; }
      if (mod || e.altKey || e.repeat) return;
      if (e.key === "Escape") { if (ed.floating) ed.setFloating(null); else ed.setSelection(null); return; }
      if (e.code === "KeyG") { e.preventDefault(); ed.setGrid(g => !g); return; }
      const t = ed.tools.find(t => t.code === e.code);
      if (t) { e.preventDefault(); ed.setTool(t.id); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
