"use client";
import { Alert } from "@/components/ui/status-alert";
import { Disclosure } from "@/components/ui/disclosure";
import { CanvasToolbar, ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { SideHandles, sideColumns, sideProps, useSidePanels } from "@/components/ui/side-panels";
import { cn, choice } from "@/lib/utils";
import { useEffect, useId, useMemo, useReducer, useRef, useState, useSyncExternalStore, type ComponentProps } from "react";
import Image from "next/image";
import { getBrowserArtwork, saveBrowserArtwork, deleteBrowserArtwork } from "@/lib/artwork-browser";
import { Maximize, Minimize, SelectArea as SquareDashedMousePointer, Eraser, Pipette, Redo as Redo2, FolderOpen, FileCode as FileJson, Hand, LockOpen, Ban } from "@/components/ui/icons";
import { Check, ChevronDown, ChevronLeft, ChevronRight, TextFont, Close as X, Download, Pencil, Layers, Lock, Palette, ImageAdd as ImagePlus, MagicWand, Plus, Refresh as RotateCcw, Spinner as LoaderCircle, Trash as Trash2, Undo as Undo2, Video } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { PENDING_PATTERN_KEY, SaveToAccount, readCloudId, writeCloudId } from "@/components/save-to-account";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { MockupPanel } from "@/components/mockup-panel";
import { AiPhotoPanel } from "@/components/ai-photo-panel";
import { TemplateMockupPanel } from "@/components/template-mockups";
import { IMAGE_ACCEPT, ImageDropzone } from "@/components/ui/image-dropzone";
import { SeoPanel, keywordLibrary, loadSavedKeywords } from "@/components/seo-panel";
import { Input } from "@/components/ui/input";
import { ElasticSlider } from "@/components/ui/elastic-slider";
import { PdfOptions } from "./pdf-options";
import { StitchCanvas, type Tool } from "./stitch-canvas";
import { ThreadPicker } from "./thread-picker";
import { BackstitchPanel } from "./backstitch-panel";
import { traceBackstitch } from "@/lib/backstitch";
import { symbolText } from "@/lib/pdf-symbols";
import { ConversionCancelled, convertAsync } from "@/lib/convert-async";
import { analyzeArtwork, convertWithinBudget, photoImportSettings, refinedSettings, stitchCount } from "@/lib/auto-refine";
import { fabricCountsWith, flossCodes, isFabricCount, halfThread, hoopSpan, isolatedCells, mergeRareColors, setStitchType, threadKey, patternStats, resizePattern, safeFilename, stitchesForInches, threadChanges, trimPattern, validatePattern } from "@/lib/pattern";
import { HOOP_PAD, frameFit, validatePdfSettings } from "@/lib/pdf-settings";
import { announceDownload, downloadBlob, loadImage, readFile } from "@/lib/image";
import { CANVAS_SURFACES, previewPng, type CanvasBackground, type ViewMode } from "@/lib/render";
import { getStitchStyle, setStitchStyle, STITCH_STYLES, subscribeStitchStyle } from "@/lib/stitch-texture";
import { fontTextMask, TEXT_FONTS } from "@/lib/text-fonts";
import { DEFAULT_TEXT_TOOL, TextToolPanel } from "./text-tool-panel";
import { EDITOR_SETTINGS, FRAME_PRESETS, MAX_HEIGHT, MAX_WIDTH, displayDesignInches, fitCanvas, oversizeWarning, type ConversionSettings, type DisplayKind, type Pattern, type PixelBuffer, type Thread } from "@/lib/types";
import { SEO_KEYWORDS_KEY, pdfTitle, seoFactsFor, seoSubject, seoText, type SeoResult } from "@/lib/seo";
import { useSettingsHistory } from "@/hooks/use-settings-history";
import { besideSelection, clearRect, copyRect, flipClip, pasteClip, scaleClip, type Clip, type Floating, type Rect } from "@/lib/selection";
import { fromInches, toInches, measurementNumber, measurementLabel, type MeasurementUnit } from "@/lib/measurement";
import { Tabs } from "@/components/ui/segmented";
import { addBorder, CROSS_STYLES, hasBorder, lockBorder, removeBorder, type CrossBorder, type CrossStyle } from "@/lib/cross-border";
import { BLACK, ThreadSwatches } from "./thread-swatches";
import { Switch } from "@/components/ui/base/switch";

const STORAGE_KEY = "little-stitch-project-v1";
const SWAPS_KEY = "little-stitch-thread-swaps-v1";
const BACKGROUND_KEY = "little-stitch-canvas-background-v1";
// A listing holds several designs that export together: one colour PDF and one black & white PDF with every design.
// The editor works on the active design; the others wait in the listing tray. Each design's artwork is kept in
// browser image storage, so its size and colour settings still work after switching.
const LISTING_KEY = "little-stitch-listing-v1";
const SEO_KEY = "little-stitch-seo-v1";
type ListingItem = { id: string; pattern: Pattern };
// The Aida counts a project may use (validatePattern accepts the same list).
const FABRIC_COUNTS = [11, 14, 16, 18, 20, 22, 25, 28, 32];
// Stitches per inch: standard Aida from the suggestions, or any linen/evenweave count typed in (12.6). Commits on blur or
// Enter, so partial input ("1" on the way to "12.6") is never applied; an invalid entry snaps back.
function FabricCountInput({ value, onCommit, ...props }: { value: number; onCommit: (count: number) => void } & Omit<ComponentProps<"input">, "value" | "onChange">) {
  const listId = useId();
  const commit = (input: HTMLInputElement) => {
    const n = Number(input.value);
    if (isFabricCount(n) && input.value.trim() !== "") { if (n !== value) onCommit(n); } else input.value = String(value);
  };
  return (
    <>
      <input key={value} type="number" min={6} max={40} step="any" inputMode="decimal" list={listId} defaultValue={value} aria-label="Fabric count (stitches per inch)" title="Aida or linen count, decimals allowed (e.g. 12.6)"
        {...props} onBlur={e => commit(e.currentTarget)} onKeyDown={e => { if (e.key === "Enter") commit(e.currentTarget); }} />
      <datalist id={listId}>{FABRIC_COUNTS.map(v => <option key={v} value={v} />)}</datalist>
    </>
  );
}
// Outline detail = the share of a square that artwork must cover before it becomes a stitch.
const OUTLINE_PRESETS = [
  { label: "Hairline", value: 8 },
  { label: "Thin lines", value: 14 },
  { label: "Balanced", value: 22 },
  { label: "Clean", value: 35 },
  { label: "Bold", value: 50 },
];
// Outline strength = how strongly dark outline pixels win their squares, keeping thin outlines continuous.
const OUTLINE_STRENGTH_PRESETS = [
  { label: "Off", value: 0 },
  { label: "Gentle", value: 3 },
  { label: "Strong", value: 6 },
  { label: "Max", value: 10 },
];

const listingSourceId = (id: string) => `listing-source-${id}`;
const designSignature = (designs: Pattern[], name: string) => `${name}::${designs.map(d => `${d.title}:${d.width}x${d.height}:${d.palette.length}`).join("|")}`;
// Same-style artwork carries the size and colour count of the inspiration piece; other artwork opens at a small
// starting size with automatic colours.
// The shortcut modifier as the user's keyboard labels it.
const MOD_KEY = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl+";
function artworkSettings(artwork: { width?: unknown; colors?: unknown; mini?: unknown }): ConversionSettings {
  const fixed = artwork.mini === true;
  return { ...EDITOR_SETTINGS,
    width: fixed ? Math.max(12, Math.min(150, Number(artwork.width) || 40)) : Math.max(32, Math.min(64, Number(artwork.width) || 40)),
    colors: fixed ? Math.max(2, Math.min(30, Number(artwork.colors) || 8)) : Math.max(2, Math.min(8, Number(artwork.colors) || 6)) };
}
// A one-pixel-per-stitch image, scaled up in CSS: cheap enough to redraw on every edit.
const thumbnails = new WeakMap<Pattern, string>();
function thumbnail(p: Pattern) {
  const cached = thumbnails.get(p);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = p.width; canvas.height = p.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const image = ctx.createImageData(p.width, p.height);
  p.cells.forEach((c, i) => { if (c < 0) return; const rgb = p.palette[c].rgb; image.data.set([rgb[0], rgb[1], rgb[2], 255], i * 4); });
  ctx.putImageData(image, 0, 0);
  const url = canvas.toDataURL("image/png");
  thumbnails.set(p, url);
  return url;
}
const CANVAS_BACKGROUNDS: { id: CanvasBackground; label: string }[] = [
  { id: "white", label: "White" },
  { id: "grey", label: "Grey" },
  { id: "black", label: "Black" },
];
// The canvas background is remembered per browser. Reading it as an external store keeps the server render (white)
// and the first client render in agreement, then switches to the saved choice.
// If storage is blocked, the choice still works for this visit from memory.
const backgroundListeners = new Set<() => void>();
let chosenBackground: CanvasBackground | null = null;
function readBackground(): CanvasBackground {
  if (chosenBackground) return chosenBackground;
  try {
    const stored = localStorage.getItem(BACKGROUND_KEY);
    return stored === "grey" || stored === "black" ? stored : "white";
  } catch { return "white"; }
}
function subscribeBackground(listener: () => void) {
  backgroundListeners.add(listener);
  return () => { backgroundListeners.delete(listener); };
}
function chooseBackground(next: CanvasBackground) {
  chosenBackground = next;
  try { localStorage.setItem(BACKGROUND_KEY, next); } catch { /* the background is a convenience */ }
  backgroundListeners.forEach(listener => listener());
}
// Toolbar order matches the Q W E R keys, left to right.
// Compact controls of the settings column: number chips, preset buttons and their rows.
const CHIP = "grid h-7 w-14 min-w-8 place-items-center rounded-sm border border-transparent bg-muted px-1 text-center text-sm font-medium text-primary tabular-nums [appearance:textfield] focus:border-primary focus:bg-card focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
const SELECT_CHIP = "grid h-7 w-auto min-w-8 place-items-center rounded-sm border border-transparent bg-muted px-1 text-center text-sm font-medium text-primary tabular-nums [appearance:textfield] focus:border-primary focus:bg-card focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
const PRESET = "min-w-[22px] flex-1 cursor-pointer rounded-sm border bg-muted px-1 py-0.5 text-center text-xs font-medium transition-colors hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50";
const PRESET_ON = "border-primary bg-primary text-primary-foreground hover:text-primary-foreground";
const PRESET_ROW = "my-2.5 flex flex-wrap items-center gap-1 [&>span]:mr-0.5 [&>span]:shrink-0 [&>span]:text-xs [&>span]:font-medium [&>span]:text-muted-foreground";
const TOOLS = [
  { id: "pan", icon: Hand, label: "Move canvas", key: "Q", code: "KeyQ" },
  { id: "erase", icon: Eraser, label: "Erase", key: "W", code: "KeyW" },
  { id: "paint", icon: Pencil, label: "Paint", key: "E", code: "KeyE" },
  { id: "pick", icon: Pipette, label: "Pick colour", key: "R", code: "KeyR" },
  { id: "select", icon: SquareDashedMousePointer, label: "Select, flip and copy", key: "T", code: "KeyT" },
  { id: "text", icon: TextFont, label: "Add text", key: "Y", code: "KeyY" },
] as const;
function storeThreadSwaps(swaps: Map<string, Thread>) {
  try { localStorage.setItem(SWAPS_KEY, JSON.stringify([...swaps])); } catch { /* swaps are a convenience */ }
}
// Common finished sizes in inches (width × height); one click sets the stitch canvas for the chosen fabric.
const DISPLAY_NAMES: Record<DisplayKind, string> = { hoop: "Hoop", qsnap: "Q-Snap", frame: "Frame" };
// Finished size new uploads start at (140 × 196 stitches on 14-count).
const DEFAULT_SIZE = { width: "10", height: "14" };
const COLOR_PRESETS = [6, 16, 24, 32, 36, 46, 58];

type History = { present: Pattern | null; past: Pattern[]; future: Pattern[] };
type Action = { type: "restore"; history: History } | { type: "clear" } | { type: "replace"; pattern: Pattern } | { type: "load"; pattern: Pattern } | { type: "commit"; cells: number[] } | { type: "meta"; patch: Partial<Pattern> } | { type: "undo" } | { type: "redo" };

function historyReducer(state: History, action: Action): History {
  if (action.type === "restore") return action.history;
  if (action.type === "undo") {
    if (!state.present || !state.past.length) return state;
    return { present: keepBackstitch(state.past[state.past.length - 1], state.present), past: state.past.slice(0, -1), future: [state.present, ...state.future].slice(0, 40) };
  }
  if (action.type === "redo") {
    if (!state.present || !state.future.length) return state;
    return { present: keepBackstitch(state.future[0], state.present), past: [...state.past, state.present].slice(-40), future: state.future.slice(1) };
  }
  // Switching listing designs starts a fresh history, so Undo never jumps to another design.
  // The canvas shows only the pattern area: no blank editing margin (old saved margins are trimmed off; the requested canvas stays).
  if (action.type === "clear") return { present: null, past: [], future: [] };
  if (action.type === "load") return { present: trimPattern(action.pattern), past: [], future: [] };
  if (action.type === "meta") return state.present ? { ...state, present: { ...state.present, ...action.patch } } : state;
  const next = action.type === "replace" ? trimPattern(action.pattern) : state.present ? { ...state.present, cells: action.cells, testStitched: false } : null;
  return { present: next, past: state.present ? [...state.past, state.present].slice(-40) : [], future: [] };
}

// Backstitch is set outside the stitch history (like the title): undo/redo keep the current lines on a same-size chart.
const keepBackstitch = (next: Pattern, current: Pattern): Pattern => next.width === current.width && next.height === current.height ? { ...next, backstitch: current.backstitch } : next;

function message(e: unknown) {
  return e instanceof Error ? e.message : "Something went wrong. Please try again.";
}


// A tiny chart of each border preset around a blank panel (the same frame op as the real chart).
function BorderSwatch({ style }: { style: CrossStyle }) {
  return <canvas aria-hidden className="h-12 [image-rendering:pixelated]" ref={c => {
    if (!c) return;
    const grey = { code: "", name: "", hex: "#8a8a86", rgb: [138, 138, 134] };
    const { pattern: p } = addBorder({ version: 1, title: "", width: 20, height: 26, cells: new Array(20 * 26).fill(0), palette: [grey], fabricCount: 14, strands: 2, notes: "", testStitched: false }, style, 1, BLACK, false), ctx = c.getContext("2d")!;
    c.width = p.width; c.height = p.height;
    // Blank fabric in light grey, so the stamp's white paper shows.
    p.cells.forEach((v, i) => { ctx.fillStyle = v < 0 ? "#e4e4e0" : p.palette[v].hex; ctx.fillRect(i % p.width, Math.floor(i / p.width), 1, 1); });
  }} />;
}

// Embeds the full editor (no site header, no saved project) in another page's dialog, e.g. the KDP book.
export type StudioEmbed = { edited?: boolean; draft?: import("@/lib/kdp-project").KdpEditorDraft; onDraft?: (draft: import("@/lib/kdp-project").KdpEditorDraft) => void; pattern: Pattern; source: string; settings: ConversionSettings; onDone: (pattern: Pattern, settings: ConversionSettings, source: string) => void; onCancel: () => void };
export function Studio({ embed }: { embed?: StudioEmbed } = {}) {
  const [history, dispatch] = useReducer(historyReducer, { present: null, past: [], future: [] });
  const pattern = history.present;
  // Embedded (the KDP book's edit dialog): nothing is read from or written to the main editor's saved project.
  const persist = !embed;
  const saveArt = (artwork: Parameters<typeof saveBrowserArtwork>[0]) => persist ? saveBrowserArtwork(artwork) : Promise.resolve();
  const deleteArt = (id: string) => persist ? deleteBrowserArtwork(id) : Promise.resolve();
  const storeSwaps = (swaps: Map<string, Thread>) => { if (persist) storeThreadSwaps(swaps); };
  const lsSet = (key: string, value: string) => { if (persist) localStorage.setItem(key, value); };
  const lsRemove = (key: string) => { if (persist) localStorage.removeItem(key); };
  const [settings, setSettings] = useState<ConversionSettings>(EDITOR_SETTINGS);
  const [outlineChange, setOutlineChange] = useState("");
  const outlineStrength = settings.outlineBoost ?? 0;
  const [draftWidth, setDraftWidth] = useState<string | null>(null);
  const [draftColors, setDraftColors] = useState<string | null>(null);
  useSettingsHistory(pattern, settings, s => { setSettings(s); setDraftWidth(null); setDraftColors(null); });
  const [source, setSource] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState("");
  const pixelsRef = useRef<PixelBuffer | null>(null);
  const [ready, setReady] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const panels = useSidePanels("sora:panels:studio");
  const [converting, setConverting] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const exit = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [expanded]);
  const [busy, setBusy] = useState<string | null>(null);
  // Decides the zip's photo set: custom-from-photo listings lead with the covers; otherwise one design = single, several = bundle.
  // shortcut: the custom-listing checkbox was removed from Export; flip to true here (or restore the checkbox) to build custom-photo zips.
  const customListing = false as boolean;
  // Read by the window key handler, which is registered once.
  const busyRef = useRef<string | null>(busy);
  const [stage, setStage] = useState<string | null>(null);
  const processing = busy || (converting ? stage ?? "Updating stitches" : null);
  const patternRef = useRef(pattern);
  useEffect(() => { busyRef.current = processing; patternRef.current = pattern; });
  // Backstitch follows the artwork: re-traced (debounced) when its settings, the conversion settings, the artwork or the
  // chart's placement change. The conversion's chart sits at pattern.canvas inside the edit padding.
  // shortcut: assumes the classic placement (artworkPlacement); after a resize of an edited chart, or with the Stitchfully engine, lines can sit a square off. Re-trace from that engine's placement if it matters.
  const traceKey = pattern?.backstitch && source ? JSON.stringify([pattern.backstitch.settings, settings, source, pattern.canvas?.left ?? 0, pattern.canvas?.top ?? 0, pattern.width, pattern.height]) : null;
  useEffect(() => {
    if (!traceKey) return;
    const timer = setTimeout(() => {
      const p = patternRef.current, pixels = pixelsRef.current;
      if (!p?.backstitch || !pixels) return;
      try {
        const dx = p.canvas?.left ?? 0, dy = p.canvas?.top ?? 0;
        const paths = traceBackstitch(pixels, settings, p.backstitch.settings).map(q => q.map((v, i) => v + (i % 2 ? dy : dx)));
        dispatch({ type: "meta", patch: { backstitch: { ...p.backstitch, paths } } });
        setSaved(false);
      } catch (e) { setError(message(e)); }
    }, 150);
    return () => clearTimeout(timer);
  }, [traceKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pattern || pendingOrigin.current === undefined) return;
    origin.current = { cells: pattern.cells, palette: pattern.palette, base: pendingOrigin.current };
    pendingOrigin.current = undefined;
  }, [pattern]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saved, setSaved] = useState(false);
  // The account pattern this project saves to (components/save-to-account), if any.
  const [cloudId, setCloudIdState] = useState<string | null>(null);
  const setCloudId = (id: string | null) => { setCloudIdState(id); if (persist) writeCloudId(id); };
  const [tool, setTool] = useState<Tool>("pan");
  const [activeColor, setActiveColor] = useState(0);
  // The border on the chart (lib/cross-border): re-applied after every regenerate or resize, so size and colour changes keep it.
  // shortcut: lives in editor state, not the saved pattern; after a reload the border stays as stitches but can't be swapped or removed (Undo still works in-session).
  const [border, setBorder] = useState<CrossBorder | null>(null), [borderWidth, setBorderWidth] = useState(1);
  const [borderThread, setBorderThread] = useState<Thread>(BLACK), [borderPad, setBorderPad] = useState(false);
  const [brush, setBrush] = useState(1);
  const [mode, setMode] = useState<ViewMode>("stitches");
  // Grid lines are never drawn on the editing canvas.
  const grid = false;
  const background = useSyncExternalStore(subscribeBackground, readBackground, () => "white" as const);
  const stitchStyle = useSyncExternalStore(subscribeStitchStyle, getStitchStyle, () => "gaps" as const);
  const [viewKey, setViewKey] = useState(0);
  const [threadPicker, setThreadPicker] = useState<"bar" | null>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const operation = useRef(0);
  const conversionSequence = useRef(0);
  // Thread replacements the user made (old DMC code -> new thread), re-applied whenever settings regenerate the chart.
  const threadSwaps = useRef(new Map<string, Thread>());
  // The chart exactly as the last conversion (base null) or size-only resize (base = the chart it was resized from)
  // produced it. Anything else is a manual edit: size changes then resize the edited chart instead of regenerating it
  // from the image, so painted stitches and colour changes survive. Repeated resizes start from the same base.
  const origin = useRef<{ cells: number[]; palette: Thread[]; base: Pattern | null } | null>(null);
  const pendingOrigin = useRef<Pattern | null | undefined>(undefined);
  const [listing, setListing] = useState<ListingItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [listingTitle, setListingTitle] = useState("");
  const activeIdRef = useRef(activeId);
  useEffect(() => { activeIdRef.current = activeId; });
  const designInput = useRef<HTMLInputElement>(null);
  const [seo, setSeo] = useState<{ signature: string; result: SeoResult } | null>(null);
  // Select tool: the selected squares, and a copy lifted off them that floats until it is pasted. A floating copy
  // survives switching designs, so a motif can be reused across a listing.
  const [selection, setSelection] = useState<Rect | null>(null);
  const [floating, setFloating] = useState<Floating | null>(null);
  // Text tool: its settings, and a counter that places a fresh copy after the last one was pasted.
  const [textTool, setTextTool] = useState(DEFAULT_TEXT_TOOL);
  const [textPlacement, setTextPlacement] = useState(0);
  const keyActions = useRef<{ paste: () => boolean; cancel: () => void; copy: () => boolean; pasteKey: () => boolean }>({ paste: () => false, cancel: () => {}, copy: () => false, pasteKey: () => false });
  // Squares copied with ⌘/Ctrl+C, and where they came from, so ⌘/Ctrl+V can float a copy beside them.
  const clipboard = useRef<{ clip: Clip; source: Rect } | null>(null);
  const [seoBusy, setSeoBusy] = useState(false);
  const [savedKeywords, setSavedKeywords] = useState<string[]>([]);

  const stats = useMemo(() => (pattern ? patternStats(pattern) : null), [pattern]);
  // Stitchability, shown so cleanup and dithering changes can be judged before keeping them (Undo reverts).
  const [rareLimit, setRareLimit] = useState(30);
  const quality = useMemo(() => {
    if (!pattern) return null;
    const counts = patternStats(pattern).counts;
    return { isolated: isolatedCells(pattern).length, changes: threadChanges(pattern), rare: counts.filter(n => n > 0 && n < rareLimit).length };
  }, [pattern, rareLimit]);
  const [measurementUnit, setMeasurementUnit] = useState<MeasurementUnit>("in");
  const unitName = measurementUnit === "cm" ? "centimetres" : "inches";
  const sizeNumber = (inches: number) => measurementNumber(inches, measurementUnit);
  const sizeLabel = (inches: number) => measurementLabel(inches, measurementUnit);
  const [sizeInches, setSizeInches] = useState(DEFAULT_SIZE);
  // The frame or hoop picked (preset or custom); typing or picking a plain inch size clears it.
  const [display, setDisplay] = useState<{ kind: DisplayKind; width: number; height: number } | null>(null);
  const [customDisplay, setCustomDisplay] = useState({ kind: "frame" as DisplayKind, width: "", height: "" });
  // Fabric and size choices are only picked until Apply; then they change the chart together. "applying" lasts until the
  // new chart arrives.
  const [pendingFabric, setPendingFabric] = useState<number | null>(null);
  const [sizeState, setSizeState] = useState<"clean" | "pending" | "applying">("clean");
  const sizeStateRef = useRef(sizeState); sizeStateRef.current = sizeState;
  const applied = useMemo(() => (pattern ? patternStats(trimPattern(pattern)) : null), [pattern]);
  // When nothing is waiting to apply, the boxes and highlights show the chart as it is (after a refresh, a fabric change
  // elsewhere, a width edit…), so a highlighted option is always the applied one.
  const displayRef = useRef(display); displayRef.current = display;
  // Set when a plain inch size is applied, so a hoop/frame saved with the pattern is not picked again.
  const plainSize = useRef(false);
  useEffect(() => {
    if (!pattern || !applied || sizeStateRef.current === "pending") return;
    if (sizeStateRef.current === "applying") setSizeState("clean");
    const count = pattern.fabricCount, over = pattern.pdfSettings?.stitchingOver ?? 1, d = displayRef.current;
    setSizeInches({ width: String(+applied.chartInchesWidth.toFixed(2)), height: String(+applied.chartInchesHeight.toFixed(2)) });
    // The frame size is the chart without its border (the border grows the chart around it).
    const on = border && hasBorder(pattern, border) ? border : null, bw = on ? 2 * on.grow : 0, bh = on ? 2 * on.grow + on.extra : 0;
    const matches = (x: { kind: DisplayKind; width: number; height: number }) => { const e = displayDesignInches(x.kind, x.width, x.height); return Math.floor(e.width * count / over) === applied.chartWidth - bw && Math.floor(e.height * count / over) === applied.chartHeight - bh; };
    // The picked hoop/frame travels with the pattern so the PDF cover names it; after a refresh it is highlighted again.
    const saved = pattern.pdfSettings?.display;
    const picked = d ? (matches(d) ? d : null) : saved && !plainSize.current && matches(saved) ? saved : null;
    if (picked !== d) setDisplay(picked);
    if (JSON.stringify(picked ?? undefined) !== JSON.stringify(saved)) updateMeta({ pdfSettings: { ...validatePdfSettings(pattern.pdfSettings), display: picked ?? undefined } });
  }, [pattern, applied, border]);
  function selectDisplay(kind: DisplayKind, width: number, height = width) {
    const d = displayDesignInches(kind, width, height);
    if (!(d.width > 0 && d.height > 0)) return;
    setSizeInches({ width: String(+d.width.toFixed(2)), height: String(+d.height.toFixed(2)) });
    setDisplay({ kind, width, height: kind === "hoop" ? width : height }); setSizeState("pending"); plainSize.current = false;
  }
  function selectCustom(next: typeof customDisplay) {
    setCustomDisplay(next);
    const w = toInches(Number(next.width), measurementUnit), h = next.kind === "hoop" ? w : toInches(Number(next.height), measurementUnit);
    if (w > 1 && h > 1) selectDisplay(next.kind, w, h);
  }
  function changeMeasurementUnit(nextUnit: MeasurementUnit) {
    // Convert the draft boxes without selecting or resizing the pattern.
    const convert = (value: string) => value.trim() && Number.isFinite(Number(value))
      ? String(+fromInches(toInches(Number(value), measurementUnit), nextUnit).toFixed(10)) : value;
    setCustomDisplay(current => ({ ...current, width: convert(current.width), height: convert(current.height) }));
    setMeasurementUnit(nextUnit);
  }
  function applySize() {
    const count = pendingFabric ?? pattern?.fabricCount ?? 14;
    setPendingFabric(null); setSizeState("applying");
    if (display) applyDisplay(display.kind, display.width, display.height, count);
    else if (Number(sizeInches.width) > 0) applyInches(Number(sizeInches.width), Number(sizeInches.height), count);
    else { updateMeta({ fabricCount: count }); }
  }
  // Every design that exports together; the active one always reflects the live editor.
  const designs = useMemo(() => (listing.length ? listing.map(item => (item.id === activeId && pattern ? pattern : item.pattern)) : pattern ? [pattern] : []), [listing, activeId, pattern]);
  // What gets exported (PDFs, mockups, AI photos, video, preview): the designs without the editing margin.
  const exportDesigns = useMemo(() => designs.map(trimPattern), [designs]);
  const exportPattern = pattern ? exportDesigns[Math.max(0, listing.findIndex(item => item.id === activeId))] ?? null : null;
  const exportName = (listing.length ? listingTitle.trim() || designs[0]?.title : pattern?.title) || "Cross stitch pattern";
  const signature = designSignature(designs, exportName);
  // Palette entries in use, most-stitched first, for the footer under the canvas.
  const usedThreads = useMemo(() => (pattern && stats ? pattern.palette.map((thread, index) => ({ thread, index, count: stats.counts[index] })).filter(t => t.count > 0).sort((a, b) => b.count - a.count) : []), [pattern, stats]);
  // DMC threads to buy (blends reuse them), matching the Thread colours setting; blends are extra chart symbols.
  const flossCount = useMemo(() => (pattern ? flossCodes(pattern).length : 0), [pattern]), blendCount = usedThreads.filter(t => t.thread.blend).length;
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty("--studio-header-height", `${header.getBoundingClientRect().height}px`);
    });
    observer.observe(header);
    return () => { observer.disconnect(); document.documentElement.style.removeProperty("--studio-header-height"); };
  }, []);

  // Any requested size is scaled down to fit the largest canvas, keeping its proportions, instead of an error.
  const imageAspect = () => { const px = pixelsRef.current; return px ? px.width / px.height : undefined; };
  function applyWidth(val: number) {
    setDraftWidth(null);
    changeSettings({ ...settings, ...fitCanvas(Math.max(12, Math.round(val)), settings.height, imageAspect()) });
  }

  // Finished size in inches → stitch canvas on the current fabric (height optional: blank keeps the image's proportions).
  // Canvas for a finished size in inches on the chart's fabric, exactly W × H (10×14 on 14-count = 140 × 196). The image
  // fits inside it whole; a canvas shaped unlike the image leaves unstitched rows or columns.
  function inchesCanvas(inchesWidth: number, inchesHeight?: number, aspect = imageAspect(), count = pattern?.fabricCount ?? 14) {
    const over = pattern?.pdfSettings?.stitchingOver ?? 1;
    const width = stitchesForInches(inchesWidth, count, over), height = inchesHeight && inchesHeight > 0 ? stitchesForInches(inchesHeight, count, over) : undefined;
    return { height: undefined, ...fitCanvas(width, height, aspect) };
  }
  function applyInches(inchesWidth: number, inchesHeight?: number, fabric?: number) {
    plainSize.current = true; setDraftWidth(null); setError(""); setDisplay(null);
    changeSettings({ ...settings, ...inchesCanvas(inchesWidth, inchesHeight, imageAspect(), fabric) }, fabric);
  }
  // Frame or hoop → the finished design size that fits inside it on the current fabric (stitches rounded down so it
  // never outgrows the frame); the inch boxes show that finished size.
  function applyDisplay(kind: DisplayKind, width: number, height = width, fabric?: number) {
    // Always width × height: 5×7 is 5 wide, 7 tall.
    const d = displayDesignInches(kind, width, height), count = fabric ?? pattern?.fabricCount ?? 14, over = pattern?.pdfSettings?.stitchingOver ?? 1;
    if (!(d.width > 0 && d.height > 0)) return;
    setSizeInches({ width: String(+d.width.toFixed(2)), height: String(+d.height.toFixed(2)) });
    setDisplay({ kind, width, height: kind === "hoop" ? width : height });
    setDraftWidth(null); setError("");
    changeSettings({ ...settings, height: undefined, ...fitCanvas(Math.floor(d.width * count / over), Math.floor(d.height * count / over), imageAspect()) }, fabric);
  }

  function applyColors(val: number) {
    const clamped = Math.max(1, Math.min(150, Math.round(val)));
    setDraftColors(null);
    changeSettings({ ...settings, colors: clamped, autoColors: false });
  }

  function applyThreadSwaps(next: Pattern): Pattern {
    if (!threadSwaps.current.size) return next;
    // A swap changes the thread but keeps how it is worked (a half-stitch entry stays a half stitch).
    const resolve = (t: Thread) => { let current = t; for (let n = 0; n < 20 && threadSwaps.current.has(current.code); n++) current = threadSwaps.current.get(current.code)!; return current === t ? t : t.half ? halfThread(current) : current; };
    const palette: Thread[] = [], remap: number[] = [];
    for (const thread of next.palette) {
      const swapped = resolve(thread), existing = palette.findIndex(t => threadKey(t) === threadKey(swapped));
      remap.push(existing >= 0 ? existing : palette.push(swapped) - 1);
    }
    return { ...next, palette, cells: next.cells.map(c => (c < 0 ? c : remap[c])) };
  }

  // `base`: null when `next` is a fresh conversion, the source chart when it is a resize; omitted for edits.
  function replace(next: Pattern, base?: Pattern | null) {
    pendingOrigin.current = base;
    dispatch({ type: "replace", pattern: next });
    setActiveColor(0);
    setSaved(false);
    setThreadPicker(null);
  }

  useEffect(() => {
    let cancelled = false;
    let generatedUrl: string | undefined;
    async function initialize() {
      // Yield once so a cancelled (StrictMode) first run never dispatches; otherwise Undo starts enabled.
      await null;
      if (cancelled) return;
      try {
        if (embed) {
          const draft = embed.draft;
          const pixels = await loadImage(draft?.source ?? embed.source);
          if (cancelled) return;
          pixelsRef.current = pixels; setSource(draft?.source ?? embed.source); setSourceName(embed.pattern.title);
          setSettings(draft?.settings ?? embed.settings);
          // Manual edits must resize the chart rather than regenerate it from the original image.
          pendingOrigin.current = draft ? (draft.unedited ? draft.originBase ?? null : undefined) : embed.edited ? undefined : null;
          if (draft) {
            dispatch({ type: "restore", history: { present: draft.pattern, past: draft.past, future: draft.future } });
            setTool(draft.tool); setActiveColor(draft.activeColor); setBrush(draft.brush); setMode(draft.mode);
            threadSwaps.current = new Map(draft.threadSwaps ?? []);
            setSelection(draft.selection ?? null); setFloating(draft.floating ?? null); clipboard.current = draft.clipboard ?? null;
            if (draft.background) chooseBackground(draft.background);
            if (draft.sizeInches) setSizeInches(draft.sizeInches);
            setExpanded(draft.expanded ?? false); setDraftWidth(draft.draftWidth ?? null); setDraftColors(draft.draftColors ?? null);
          } else dispatch({ type: "load", pattern: embed.pattern });
          return;
        }
        try { setSavedKeywords(loadSavedKeywords()); const savedSeo = JSON.parse(localStorage.getItem(SEO_KEY) || "null"); if (savedSeo?.result?.title && typeof savedSeo.signature === "string") setSeo(savedSeo); } catch { /* SEO drafts are a convenience */ }
        // A pattern opened from My patterns (app/(app)/patterns) replaces the current project and stays linked to it.
        const pendingPattern = sessionStorage.getItem(PENDING_PATTERN_KEY);
        if (pendingPattern) {
          sessionStorage.removeItem(PENDING_PATTERN_KEY);
          const { id, pattern: raw } = JSON.parse(pendingPattern);
          const project = validatePattern(raw);
          pendingOrigin.current = null;
          dispatch({ type: "replace", pattern: project });
          setListing([]); setActiveId(null); setListingTitle("");
          setCloudId(typeof id === "string" ? id : null);
          setNotice(id ? `“${project.title}” opened from your account. Upload its artwork again if you want to regenerate it.` : `“${project.title}” opened in the editor.`);
          return;
        }
        setCloudIdState(readCloudId());
        const pendingListing = sessionStorage.getItem("sorastitch-pending-listing");
        if (pendingListing) {
          setCloudId(null);
          sessionStorage.removeItem("sorastitch-pending-listing");
          const artworks = JSON.parse(pendingListing);
          if (!Array.isArray(artworks) || !artworks.length || artworks.length > 20) throw new Error("Invalid listing selection.");
          const items: ListingItem[] = [];
          let first: { pixels: PixelBuffer; url: string; settings: ConversionSettings; blob: Blob } | null = null;
          for (const artwork of artworks) {
            let blob: Blob | undefined;
            if (typeof artwork.browserId === "string") blob = (await getBrowserArtwork(artwork.browserId))?.blob;
            else if (typeof artwork.url === "string" && /^\/api\/artwork\/[a-f0-9-]{36}$/.test(artwork.url)) blob = await fetch(artwork.url).then(r => (r.ok ? r.blob() : undefined));
            if (!blob) continue;
            if (cancelled) return;
            const url = URL.createObjectURL(blob);
            const pixels = await loadImage(url);
            const nextSettings = artworkSettings(artwork);
            const next = await convertAsync(pixels, nextSettings, String(artwork.title || "New design").slice(0, 120));
            if (cancelled) { URL.revokeObjectURL(url); return; }
            const id = crypto.randomUUID();
            await saveArt({ id: listingSourceId(id), blob, title: next.title, width: next.width, colors: next.palette.length, createdAt: new Date().toISOString() }).catch(() => {});
            items.push({ id, pattern: next });
            if (!first) { first = { pixels, url, settings: nextSettings, blob }; generatedUrl = url; } else URL.revokeObjectURL(url);
          }
          if (!items.length || !first) throw new Error("These artworks are no longer in this browser. Upload your downloaded PNGs instead.");
          const stored = localStorage.getItem(STORAGE_KEY);
          if (stored) dispatch({ type: "replace", pattern: validatePattern(JSON.parse(stored)) });
          await saveArt({ id: "editor-source", blob: first.blob, title: items[0].pattern.title, width: items[0].pattern.width, colors: items[0].pattern.palette.length, createdAt: new Date().toISOString() }).catch(() => {});
          threadSwaps.current.clear();
          storeSwaps(threadSwaps.current);
          pendingOrigin.current = null;
          dispatch({ type: "replace", pattern: items[0].pattern });
          setListing(items); setActiveId(items[0].id); setListingTitle(items[0].pattern.title);
          setSettings(first.settings);
          pixelsRef.current = first.pixels;
          setSource(first.url);
          setSourceName(items[0].pattern.title);
          setNotice(`${items.length} designs opened as one listing. Review each one in the listing tray before exporting.`);
          return;
        }
        try {
          const savedListing = JSON.parse(localStorage.getItem(LISTING_KEY) || "null");
          if (savedListing && Array.isArray(savedListing.items) && savedListing.items.length && typeof savedListing.activeId === "string") {
            const items: ListingItem[] = savedListing.items.map((item: ListingItem) => ({ id: String(item.id), pattern: validatePattern(item.pattern) }));
            if (items.some(item => item.id === savedListing.activeId)) { setListing(items); setActiveId(savedListing.activeId); setListingTitle(String(savedListing.title || "")); }
          }
        } catch { /* a broken listing should not block the editor */ }
        const pending = sessionStorage.getItem("sorastitch-pending-artwork");
        if (pending) {
          setCloudId(null);
          const artwork = JSON.parse(pending);
          let imageUrl: string;
          if (typeof artwork.browserId === "string") {
            const saved = await getBrowserArtwork(artwork.browserId);
            if (!saved) throw new Error("This artwork is no longer in this browser. Upload your downloaded PNG instead.");
            if (cancelled) return;
            generatedUrl = URL.createObjectURL(saved.blob);
            imageUrl = generatedUrl;
          } else {
            if (typeof artwork.url !== "string" || !/^\/api\/artwork\/[a-f0-9-]{36}$/.test(artwork.url)) throw new Error("Invalid generated artwork. Download and upload the PNG instead.");
            imageUrl = artwork.url;
          }
          const pixels = await loadImage(imageUrl);
          if (cancelled) return;
          const nextSettings = artworkSettings(artwork);
          const next = await convertAsync(pixels, nextSettings, String(artwork.title || "New design"));
          const artworkBlob=await fetch(imageUrl).then(response=>response.blob());
          await saveArt({id:"editor-source",blob:artworkBlob,title:next.title,width:next.width,colors:next.palette.length,createdAt:new Date().toISOString()}).catch(()=>{});
          const stored = localStorage.getItem(STORAGE_KEY);
          if (stored) dispatch({ type: "replace", pattern: validatePattern(JSON.parse(stored)) });
          threadSwaps.current.clear();
          storeSwaps(threadSwaps.current);
          pendingOrigin.current = null;
          dispatch({ type: "replace", pattern: next });
          // A single artwork opened from Ideas starts a fresh single-design project.
          setListing([]); setActiveId(null); setListingTitle("");
          setSettings(nextSettings);
          pixelsRef.current = pixels;
          setSource(imageUrl);
          setSourceName(next.title);
          setNotice("Generated artwork is ready. Review the grid and colors before exporting. Undo restores your previous project.");
          sessionStorage.removeItem("sorastitch-pending-artwork");
          return;
        }
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const project = validatePattern(JSON.parse(stored));
          if (!cancelled) {
            // Loaded charts count as unedited, like any other setting change, resizing regenerates them from the artwork
            // (when it is restored) instead of stretching the old stitches; Undo brings the loaded chart back.
            pendingOrigin.current = null;
            dispatch({ type: "replace", pattern: project });
            setNotice("Your last project is restored. Upload its artwork again if you want to regenerate it.");
            setSaved(true);
            const original=await getBrowserArtwork("editor-source").catch(()=>undefined);
            if(original){
              generatedUrl=URL.createObjectURL(original.blob);const pixels=await loadImage(generatedUrl);
              if(cancelled)return;pixelsRef.current=pixels;setSource(generatedUrl);setSourceName(original.title);
              try { const swaps = JSON.parse(localStorage.getItem(SWAPS_KEY) || "[]"); if (Array.isArray(swaps)) threadSwaps.current = new Map(swaps.filter(e => Array.isArray(e) && typeof e[0] === "string" && e[1] && /^#[0-9a-f]{6}$/i.test(e[1].hex))); } catch { /* ignore a broken entry */ }
              setSettings(s=>({...s,width:project.width,colors:flossCodes(project).length}));
            }
          }
          return;
        }
        const pixels = await loadImage("/example-goose.png");
        if (cancelled) return;
        pixelsRef.current = pixels;
        setSource("/example-goose.png");
        setSourceName("Christmas goose · example");
        const defaultPattern = await convertAsync(pixels, EDITOR_SETTINGS, "Christmas Goose");
        if (cancelled) return;
        // Keep the example as the source artwork so its settings still work after a reload.
        void fetch("/example-goose.png").then(r => r.blob()).then(blob => saveArt({id:"editor-source",blob,title:defaultPattern.title,width:defaultPattern.width,colors:defaultPattern.palette.length,createdAt:new Date().toISOString()})).catch(()=>{});
        threadSwaps.current.clear();
        storeSwaps(threadSwaps.current);
        // A fresh conversion: size changes regenerate it from the image instead of resampling the stitches.
        pendingOrigin.current = null;
        dispatch({ type: "replace", pattern: defaultPattern });
      } catch (e) {
        if (!cancelled) setError(message(e));
      } finally {
        if (!cancelled) setReady(true);
      }
    }
    void initialize();
    return () => {
      cancelled = true;
      if (generatedUrl) URL.revokeObjectURL(generatedUrl);
    };
    // The storage helpers only depend on `embed`, which is fixed for this editor instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready || !pattern) return;
    const timer = setTimeout(() => {
      try {
        lsSet(STORAGE_KEY, JSON.stringify(pattern));
        setSaved(true);
      } catch {
        setSaved(false);
        setError("Browser storage is full or unavailable. Download a project backup to keep your work.");
      }
    }, 500);
    return () => clearTimeout(timer);
    // The storage helpers only depend on `embed`, which is fixed for this editor instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pattern]);

  const onEmbeddedDraft = embed?.onDraft;
  useEffect(() => {
    if (!ready || !pattern || !onEmbeddedDraft) return;
    const draftSource = source ?? embed?.source;
    if (!draftSource) return;
    const o = origin.current;
    onEmbeddedDraft({ pattern, source: draftSource, settings, past: history.past, future: history.future, tool, activeColor, brush, mode, grid,
      unedited: Boolean(o && pattern.cells === o.cells && pattern.palette === o.palette), originBase: o?.base ?? null,
      threadSwaps: [...threadSwaps.current], background, sizeInches, expanded, draftWidth, draftColors, selection, floating, clipboard: clipboard.current });
    // Callback identity changes when the parent saves a draft; only editor changes should publish a new one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pattern, source, settings, history.past, history.future, tool, activeColor, brush, mode, grid, background, sizeInches, expanded, draftWidth, draftColors, selection, floating]);

  // Remember the listing in this browser. The active design lives in the editor until another design is opened,
  // so it is written from the live pattern.
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      try {
        if (listing.length) lsSet(LISTING_KEY, JSON.stringify({ title: listingTitle, activeId, items: listing.map(item => (item.id === activeId && pattern ? { ...item, pattern } : item)) }));
        else lsRemove(LISTING_KEY);
      } catch { setError("Browser storage is full. Export this listing now to keep every design."); }
    }, 600);
    return () => clearTimeout(timer);
    // The storage helpers only depend on `embed`, which is fixed for this editor instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, listing, activeId, listingTitle, pattern]);
  useEffect(() => {
    if (!ready) return;
    try { if (seo) lsSet(SEO_KEY, JSON.stringify(seo)); lsSet(SEO_KEYWORDS_KEY, JSON.stringify(savedKeywords)); } catch { /* SEO drafts are a convenience */ }
    // The storage helpers only depend on `embed`, which is fixed for this editor instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, seo, savedKeywords]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (target.closest("input,textarea,select,[contenteditable=true]") || busyRef.current) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? "redo" : "undo" });
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        dispatch({ type: "redo" });
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "c" && !window.getSelection()?.toString()) {
        if (keyActions.current.copy()) e.preventDefault();
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "v") {
        if (keyActions.current.pasteKey()) e.preventDefault();
      } else if (e.key === "Enter" && keyActions.current.paste()) {
        e.preventDefault();
      } else if (e.key === "Escape") {
        keyActions.current.cancel();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
        // Physical key positions, so Q W E R work on any keyboard layout.
        const shortcut = TOOLS.find(t => t.code === e.code);
        if (shortcut && !busyRef.current && patternRef.current) {
          e.preventDefault();
          setTool(shortcut.id);
        }
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  async function importImage(file: File) {
    const id = ++operation.current;
    ++conversionSequence.current;
    setBusy("Opening artwork");
    setError("");
    setNotice("");
    try {
      const src = await readFile(file);
      const pixels = await loadImage(src);
      if (id !== operation.current) return;
      // Lettering is refined automatically: sized so every stroke stays legible, under the stitch budget.
      const analysis = analyzeArtwork(pixels);
      // Safe areas belong to the previous image.
      const fresh = { ...settings, safeAreas: undefined };
      // The chosen finished size (10×14 by default) applies to every upload.
      const [iw, ih] = [Number(sizeInches.width), Number(sizeInches.height)], aspect = pixels.width / pixels.height;
      const sized = iw > 0 && ih > 0 ? inchesCanvas(iw, ih, aspect) : {};
      const imageSettings = { ...photoImportSettings(pixels, fresh), autoColors: false, ...sized };
      const converted = analysis.text
        ? await convertWithinBudget(pixels, { ...refinedSettings(analysis, fresh), autoColors: false }, file.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ").slice(0, 120), convertAsync)
        : { settings: imageSettings, pattern: await convertAsync(pixels, imageSettings, file.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ").slice(0, 120)) };
      const uploadSettings = converted.settings, next = converted.pattern;
      if(id!==operation.current)return;
      await saveArt({id:"editor-source",blob:file,title:next.title,width:next.width,colors:next.palette.length,createdAt:new Date().toISOString()}).catch(()=>{});
      // In a listing, uploading replaces the active design's artwork.
      if (activeIdRef.current) await saveArt({id:listingSourceId(activeIdRef.current),blob:file,title:next.title,width:next.width,colors:next.palette.length,createdAt:new Date().toISOString()}).catch(()=>{});
      pixelsRef.current = pixels;
      setSource(src);
      setSourceName(file.name);
      setSettings({...uploadSettings, colors:flossCodes(next).length});
      threadSwaps.current.clear();
      storeSwaps(threadSwaps.current);
      replace(next, null);
      setViewKey(k => k + 1);
      setTool("pan");
      setNotice(analysis.text ? `Text detected: auto-refined to ${next.width} wide, ${stitchCount(next).toLocaleString()} stitches.` : "Pattern created. Review the outline and colours before exporting.");
    } catch (e) {
      if (id === operation.current && !(e instanceof ConversionCancelled)) setError(message(e));
    } finally {
      if (id === operation.current) setBusy(null);
    }
  }

  // Back to a blank editor: default settings, no artwork, no chart. The current listing (if any) is left alone.
  function resetAll() {
    if (!window.confirm("Reset all settings and remove the image and chart? Download a project backup first if you want to keep it.")) return;
    ++operation.current; ++conversionSequence.current;
    if (conversionTimer.current) clearTimeout(conversionTimer.current);
    if (source?.startsWith("blob:")) URL.revokeObjectURL(source);
    dispatch({ type: "clear" });
    pixelsRef.current = null; origin.current = null;
    setSource(null); setSourceName(""); setSettings(EDITOR_SETTINGS);
    setSizeInches(DEFAULT_SIZE); setDraftWidth(null); setDraftColors(null);
    setSelection(null); setTool("pan"); setConverting(false); setStage(null); setOutlineChange(""); setError("");
    threadSwaps.current.clear(); storeSwaps(threadSwaps.current);
    lsRemove(STORAGE_KEY);
    setCloudId(null);
    void deleteArt("editor-source").catch(() => {});
    setNotice("Everything is reset. Upload artwork to start a new pattern.");
  }

  async function openExample() {
    const id = ++operation.current;
    setBusy("Opening example");
    setError("");
    try {
      const pixels = await loadImage("/example-goose.png");
      if (id !== operation.current) return;
      pixelsRef.current = pixels;
      setSource("/example-goose.png");
        void deleteArt("editor-source").catch(()=>{});
      setSourceName("Christmas goose · example");
      setSettings(EDITOR_SETTINGS);
      const example=await convertAsync(pixels, EDITOR_SETTINGS, "Christmas Goose");
      const exampleBlob=await fetch("/example-goose.png").then(r=>r.blob());
      for(const id of ["editor-source",...(activeIdRef.current?[listingSourceId(activeIdRef.current)]:[])])await saveArt({id,blob:exampleBlob,title:example.title,width:example.width,colors:example.palette.length,createdAt:new Date().toISOString()}).catch(()=>{});
      threadSwaps.current.clear();
      storeSwaps(threadSwaps.current);
      replace(example, null);
      setViewKey(k => k + 1);
      setTool("pan");
      setNotice("Example loaded. Try painting a square, then Undo.");
    } catch (e) {
      setError(message(e));
    } finally {
      if (id === operation.current) setBusy(null);
    }
  }



  const conversionTimer=useRef<ReturnType<typeof setTimeout> | null>(null);
  // `fabricCount`: a new fabric applied with the size, set on the chart that comes back (not lost to a stale chart).
  function changeSettings(nextSettings: ConversionSettings, fabricCount?: number) {
    if (busy) return;
    if(conversionTimer.current)clearTimeout(conversionTimer.current);
    const sequence=++conversionSequence.current;
    setSettings(nextSettings);
    // Width/height only, on a chart with manual edits (or one with no source image): resize it, keeping the edits.
    const keys = Object.keys({ ...settings, ...nextSettings }) as (keyof ConversionSettings)[];
    const sizeOnly = keys.every(k => k === "width" || k === "height" || settings[k] === nextSettings[k]);
    const o = origin.current, unedited = Boolean(pattern && o && pattern.cells === o.cells && pattern.palette === o.palette);
    if (pattern && sizeOnly && (!unedited || o?.base || !pixelsRef.current)) {
      const chart = unedited && o?.base ? o.base : pattern, base = border && hasBorder(chart, border) ? removeBorder(chart, border) : chart;
      conversionTimer.current = setTimeout(() => {
        if (sequence !== conversionSequence.current) return;
        replace(reBorder({ ...resizePattern(base, nextSettings.width, nextSettings.height, nextSettings), ...(fabricCount ? { fabricCount } : {}) }), base);
        setError("");
        setNotice("Resized your chart and kept your stitch and colour edits. Undo restores the previous size.");
      }, 120);
      return;
    }
    if (!pixelsRef.current) {setError("Upload the original artwork to regenerate this saved chart.");return;}
    const pixels=pixelsRef.current;
    setConverting(true);
    conversionTimer.current=setTimeout(async()=>{
    try {
      const next = await convertAsync(pixels, nextSettings, pattern?.title || "My pattern", s => { if (sequence === conversionSequence.current) setStage(s); });
      if(sequence!==conversionSequence.current)return;
      if (pattern && nextSettings.coverage !== settings.coverage) {
        const difference = next.cells.filter(c => c >= 0).length - pattern.cells.filter(c => c >= 0).length;
        setOutlineChange(difference ? `${difference > 0 ? "Added" : "Removed"} ${Math.abs(difference)} outline ${Math.abs(difference) === 1 ? "stitch" : "stitches"}. Undo restores the previous chart.` : "No stitches changed at this setting.");
      }
      replace(reBorder({
        ...applyThreadSwaps(next),
        fabricCount: fabricCount ?? pattern?.fabricCount ?? 14,
        strands: pattern?.strands ?? 2,
        notes: pattern?.notes ?? "",
        pdfSettings: pattern?.pdfSettings,
        // Lines are re-traced for the new chart right after (traceKey changes with the settings).
        backstitch: pattern?.backstitch && { ...pattern.backstitch, paths: [] },
      }), null);
      setError("");
      setNotice("Live preview updated. Undo restores your previous pattern.");
    } catch (e) {
      if(sequence===conversionSequence.current&&!(e instanceof ConversionCancelled))setError(message(e));
    } finally {
      if (sequence === conversionSequence.current) { setConverting(false); setStage(null); }
    }
    },120);
  }

  // Palette index of `thread`, adding it to the chart's key when new (unused entries are skipped by stats and exports).
  // Adding a thread is no hand edit: a fresh chart stays fresh, so size changes still regenerate it.
  function ensureThread(p: Pattern, thread: Thread) {
    const i = p.palette.findIndex(t => threadKey(t) === threadKey(thread));
    if (i >= 0) return i;
    const palette = [...p.palette, thread], o = origin.current;
    dispatch({ type: "meta", patch: { palette } });
    if (o && o.cells === p.cells && o.palette === p.palette) origin.current = { ...o, palette };
    return palette.length - 1;
  }
  // Puts the current border back on a regenerated or resized chart (dropped, with a message, if it no longer fits).
  function reBorder(next: Pattern): Pattern {
    if (!border || !pattern || !hasBorder(pattern, border)) return next;
    try { const r = addBorder(next, border.style, border.width, border.thread, border.pad); setBorder(r.border); return r.pattern; }
    catch (e) { setBorder(null); setError(message(e)); return next; }
  }
  // Adds or swaps the border in the selected thread. A fresh chart stays fresh (size changes still regenerate it and
  // re-add the border); Undo takes it off.
  function applyBorder(style: CrossStyle, { width = borderWidth, thread = borderThread, pad = borderPad } = {}) {
    if (!pattern) return;
    const current = border && hasBorder(pattern, border) ? border : null;
    try {
      const o = origin.current, fresh = Boolean(o && !o.base && pattern.cells === o.cells && pattern.palette === o.palette);
      const r = addBorder(current ? removeBorder(pattern, current) : pattern, style, width, thread, pad);
      setBorder(r.border); replace(r.pattern, fresh ? null : undefined); setError("");
      setNotice(`Added a ${CROSS_STYLES.find(f => f.id === style)?.label.toLowerCase()} border in DMC ${thread.code}. Undo removes it.`);
    } catch (e) { setError(message(e)); }
  }
  function takeOffBorder() {
    if (!pattern || !border || !hasBorder(pattern, border)) return;
    const o = origin.current, fresh = Boolean(o && !o.base && pattern.cells === o.cells && pattern.palette === o.palette);
    replace(removeBorder(pattern, border), fresh ? null : undefined); setBorder(null);
    setNotice("Border removed. Undo brings it back.");
  }

  async function importProject(file: File) {
    try {
      if (file.size > 1_000_000) throw new Error("Project files must be under 1 MB.");
      threadSwaps.current.clear();
      storeSwaps(threadSwaps.current);
      replace(validatePattern(JSON.parse(await file.text())));
      setViewKey(k => k + 1);
      setTool("pan");
      void deleteArt("editor-source").catch(()=>{});
      if (activeIdRef.current) void deleteArt(listingSourceId(activeIdRef.current)).catch(()=>{});
      pixelsRef.current = null;
      setSource(null);
      setSourceName("");
      setNotice("Project opened. All stitches and thread colours are restored.");
      setError("");
    } catch (e) {
      setError(message(e));
    } finally {
      if (projectInput.current) projectInput.current.value = "";
    }
  }

  function saveProject() {
    if (!pattern) return;
    downloadBlob(new Blob([JSON.stringify(pattern, null, 2)], { type: "application/json" }), safeFilename(pattern.title) + ".stitch.json");
    setNotice("Project backup ready. Keep this file to edit your pattern later.");
  }

  async function listingPdf(variant: "colour" | "bw", summary = false) {
    const [{ createPatternPdf }, { DEFAULT_PDF_SETTINGS }] = await Promise.all([import("@/lib/pdf"), import("@/lib/pdf-settings")]);
    return createPatternPdf(exportDesigns, { ...(pattern?.pdfSettings ?? DEFAULT_PDF_SETTINGS), chartMode: variant }, { title: exportName, summary }).output("blob");
  }
  const listingReady = Boolean(stats?.total) && designs.every(d => d.cells.some(c => c >= 0));

  async function exportPdf(variant: "colour" | "bw" = "colour") {
    if (!pattern || !listingReady) return;
    setBusy("Preparing PDF");
    setError("");
    try {
      const { pdfFilename } = await import("@/lib/pdf");
      downloadBlob(await listingPdf(variant), pdfFilename({ title: exportName }, variant));
      setNotice(designs.length > 1 ? `PDF ready with all ${designs.length} designs. Check your downloads.` : "PDF ready. Check your downloads for the charts and thread key.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  // The SEO model reads the colour PDF's cover and floss pages for every design; the chart grids add nothing for SEO
  // and would make the upload many times larger.
  async function requestSeo(): Promise<SeoResult> {
    const form = new FormData();
    form.append("pdf", new File([await listingPdf("colour", true)], `${safeFilename(exportName)}.pdf`, { type: "application/pdf" }));
    form.append("keywords", JSON.stringify(keywordLibrary(savedKeywords)));
    form.append("title", exportName);
    form.append("designs", String(designs.length));
    // Single designs: the code writes the details block from these facts. Pattern Keeper is left out here: the editor
    // does not run the pre-publish check, and the line may only appear when that check passed.
    if (designs.length === 1) {
      const ai = (await import("@/lib/ai-mockup")).aiMockupState();
      form.append("facts", JSON.stringify(seoFactsFor({ ...designs[0], title: exportName }, { aiMockups: !customListing && !!ai.photo && !ai.photo.artwork && ai.photo.pattern === designs[0] })));
    }
    const response = await fetch("/api/seo", { method: "POST", body: form });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.title) throw new Error(data?.error || "SEO generation failed. Please retry.");
    setSeo({ signature, result: data });
    return data;
  }
  async function generateSeo() {
    if (!listingReady) return;
    setSeoBusy(true); setError("");
    try { await requestSeo(); setNotice("SEO ready: title, description and 13 tags."); }
    catch (e) { setError(message(e)); }
    finally { setSeoBusy(false); }
  }

  // One zip with both PDFs, every listing mockup, the square video and the SEO text, so the browser makes a single download.
  async function exportAll() {
    if (!pattern || !listingReady) return;
    setBusy("Preparing your files"); setError("");
    // The zip always carries the SEO: written alongside the other files, retried, and the export fails without it.
    const listingSeo = seo?.signature === signature ? Promise.resolve(seo.result) : (async () => {
      for (let attempt = 1; ; attempt++) {
        try { return await requestSeo(); }
        catch (e) { if (attempt >= 3) throw new Error(`Etsy SEO could not be written, so no zip was made: ${message(e)}`); }
      }
    })();
    listingSeo.catch(() => {}); // awaited before zipping; avoids an unhandled rejection while other files render
    try {
      const [{ pdfFilename }, { CROSS_STITCH_MADE_BY_ME, firstPhotoSlot, LISTING_PHOTO_ORDER, listingPhotoName, loadMockupTextures, mockupJpeg, renderMockup }, { createPatternVideo }, { zipFiles }, { aiMockupState }] = await Promise.all([import("@/lib/pdf"), import("@/lib/mockup"), import("@/lib/pattern-video"), import("@/lib/zip"), import("@/lib/ai-mockup")]);
      const kind = customListing ? "custom" : designs.length > 1 ? "bundle" : "single", order = LISTING_PHOTO_ORDER[kind], first = firstPhotoSlot(kind);
      // The custom covers show the customer's photo (the image the chart came from), when there is one.
      const photo = kind === "custom" && source ? await new Promise<HTMLImageElement | undefined>(done => { const img = new window.Image(); img.onload = () => done(img); img.onerror = () => done(undefined); img.src = source; }) : undefined;
      await loadMockupTextures();
      const name = safeFilename(exportName), files: { name: string; data: Uint8Array }[] = [];
      const add = async (filename: string, blob: Blob) => files.push({ name: filename, data: new Uint8Array(await blob.arrayBuffer()) });
      for (const variant of ["colour", "bw"] as const) {
        setBusy(`Preparing ${variant === "bw" ? "black & white" : "colour"} PDF`);
        await add(pdfFilename({ title: exportName }, variant), await listingPdf(variant));
      }
      // The stitched preview of every design (transparent PNG) sits at the top of the zip beside the PDFs.
      for (const [i, design] of exportDesigns.entries()) {
        await add(`${exportDesigns.length > 1 ? `${String(i + 1).padStart(2, "0")}-` : ""}${safeFilename(design.title)}-preview.png`, await (await fetch(previewPng(design))).blob());
      }
      // PDFs sit at the top of the zip; this listing's photos, video and SEO go together in one folder named after it.
      // Photos are numbered by Etsy slot (01 hero … 09 video) so they upload in order. No AI photo is generated here
      // (it costs a generation); the hero made in the AI photo panel goes in as 01 when it matches the chart.
      // A multi-design listing gets one subfolder per design, and the bundle photo as the listing's 01.
      const listingFolder = `${name}-listing`, ai = aiMockupState();
      let heroNote = "";
      if (kind === "custom") { /* the covers lead a custom listing: no AI hero */ }
      else if (designs.length > 1 && ai.bundle && ai.bundle.designs.length === exportDesigns.length && ai.bundle.designs.every((d, i) => d === exportDesigns[i])) await add(`${listingFolder}/${listingPhotoName(1, "hero-ai-photo")}.jpg`, ai.bundle.blob);
      else if (designs.length === 1 && ai.photo && !ai.photo.artwork && ai.photo.pattern === exportDesigns[0]) await add(`${listingFolder}/${listingPhotoName(1, "hero-ai-photo")}.jpg`, ai.photo.blob);
      else heroNote = " Slot 01 (the AI hero) is missing: make it in the AI photo panel, then export again.";
      for (const [designIndex, design] of exportDesigns.entries()) {
        const label = designs.length > 1 ? `Design ${designIndex + 1}: ` : "";
        const folder = designs.length > 1 ? `${listingFolder}/design-${designIndex + 1}-${safeFilename(design.title)}` : listingFolder;
        for (const [index, scene] of order.entries()) {
          setBusy(`${label}creating photo ${index + first}: ${scene}`);
          await add(`${folder}/${listingPhotoName(index + first, scene)}.jpg`, await mockupJpeg(design, scene, 2000, s => renderMockup(design, scene, s, { photo })));
        }
        const { blob, extension } = await createPatternVideo(design, step => setBusy(`${label}${step}`));
        await add(`${folder}/${listingPhotoName(order.length + first, "video")}.${extension}`, blob);
      }
      setBusy("Adding the made-by-me video");
      const clip = await fetch(CROSS_STITCH_MADE_BY_ME);
      if (!clip.ok) throw new Error("The made-by-me video could not be loaded. Reload the page and try again.");
      await add(`${listingFolder}/${listingPhotoName(order.length + first + 1, "made-by-me")}.mp4`, await clip.blob());
      setBusy("Writing Etsy SEO");
      await add(`${name}-etsy-seo.txt`, new Blob([seoText(await listingSeo)], { type: "text/plain" }));
      downloadBlob(zipFiles(files), `${name}-all-files.zip`);
      setNotice(`All files ready in one zip: colour and black & white PDFs${designs.length > 1 ? ` with ${designs.length} designs` : ""}, photos numbered by Etsy slot and the video in the ${name}-listing folder, plus the SEO text at the top level.${heroNote}`);
    } catch(e) { setError(message(e)); } finally { setBusy(null); }
  }

  async function switchDesign(id: string) {
    if (busy || id === activeId) return;
    const item = listing.find(i => i.id === id);
    if (!item) return;
    const op = ++operation.current;
    ++conversionSequence.current;
    setBusy("Opening design");
    try {
      if (pattern) setListing(items => items.map(i => (i.id === activeId ? { ...i, pattern } : i)));
      pendingOrigin.current = null;
      dispatch({ type: "load", pattern: item.pattern });
      setActiveId(id);
      setActiveColor(0); setThreadPicker(null); setTool("pan"); setViewKey(k => k + 1); setOutlineChange("");
      threadSwaps.current.clear();
      storeSwaps(threadSwaps.current);
      if (source?.startsWith("blob:")) URL.revokeObjectURL(source);
      const saved = await getBrowserArtwork(listingSourceId(id)).catch(() => undefined);
      if (op !== operation.current) return;
      if (saved) {
        const url = URL.createObjectURL(saved.blob);
        pixelsRef.current = await loadImage(url);
        setSource(url); setSourceName(item.pattern.title);
        await saveArt({ ...saved, id: "editor-source" }).catch(() => {});
        setSettings(s => ({ ...s, width: item.pattern.width, colors: flossCodes(item.pattern).length }));
      } else {
        pixelsRef.current = null; setSource(null); setSourceName("");
        void deleteArt("editor-source").catch(() => {});
      }
    } catch (e) { setError(message(e)); }
    finally { if (op === operation.current) setBusy(null); }
  }

  // Adds uploaded artwork as new designs. A single-design project first becomes design 1 of the listing.
  async function addDesigns(fileList: FileList) {
    const chosen = Array.from(fileList).slice(0, 20);
    if (!chosen.length || !pattern) return;
    setBusy("Adding designs"); setError("");
    try {
      let items = listing, active = activeId;
      if (!items.length) {
        const id = crypto.randomUUID();
        const current = await getBrowserArtwork("editor-source").catch(() => undefined);
        if (current) await saveArt({ ...current, id: listingSourceId(id) }).catch(() => {});
        items = [{ id, pattern }]; active = id;
        setListingTitle(pattern.title);
      }
      const added: ListingItem[] = [];
      for (const [index, file] of chosen.entries()) {
        setBusy(`Adding design ${index + 1} of ${chosen.length}`);
        const pixels = await loadImage(await readFile(file));
        const next = await convertAsync(pixels, { ...photoImportSettings(pixels, settings), autoColors: false }, file.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ").slice(0, 120));
        const id = crypto.randomUUID();
        await saveArt({ id: listingSourceId(id), blob: file, title: next.title, width: next.width, colors: next.palette.length, createdAt: new Date().toISOString() }).catch(() => {});
        added.push({ id, pattern: { ...next, fabricCount: pattern.fabricCount, strands: pattern.strands, pdfSettings: pattern.pdfSettings } });
      }
      setListing([...items.map(i => (i.id === active ? { ...i, pattern } : i)), ...added]); setActiveId(active);
      setNotice(`Added ${added.length} ${added.length === 1 ? "design" : "designs"}. Click each one in the listing tray to review it.`);
    } catch (e) { if (!(e instanceof ConversionCancelled)) setError(message(e)); }
    finally { setBusy(null); if (designInput.current) designInput.current.value = ""; }
  }

  async function removeDesign(id: string) {
    if (busy) return;
    const index = listing.findIndex(i => i.id === id);
    if (index < 0) return;
    const remaining = listing.filter(i => i.id !== id);
    if (id === activeId && remaining.length) await switchDesign(remaining[Math.max(0, index - 1)].id);
    void deleteArt(listingSourceId(id)).catch(() => {});
    // One design left is an ordinary single-design project again.
    if (remaining.length <= 1) { remaining.forEach(i => void deleteArt(listingSourceId(i.id)).catch(() => {})); setListing([]); setActiveId(null); setListingTitle(""); }
    else setListing(remaining);
  }

  function moveDesign(id: string, step: -1 | 1) {
    setListing(items => {
      const from = items.findIndex(i => i.id === id), to = from + step;
      if (from < 0 || to < 0 || to >= items.length) return items;
      const next = [...items];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  }

  async function exportVideo(vertical = false) {
    if (!pattern || !stats?.total) return;
    setBusy(`Preparing ${vertical ? "9:16" : "square"} video`); setError("");
    try {
      const {createPatternVideo} = await import("@/lib/pattern-video");
      const {blob,extension} = await createPatternVideo(exportPattern ?? pattern,setBusy,vertical);
      downloadBlob(blob,`${safeFilename(pattern.title)}-${vertical ? "9x16" : "square"}-preview.${extension}`);
      setNotice(`${vertical ? "9:16" : "Square"} video ready (${extension.toUpperCase()}). Check your downloads.`);
    } catch(e) { setError(message(e)); } finally { setBusy(null); }
  }

  function exportPng() {
    if (!pattern) return;
    try {
      const data = previewPng(exportPattern ?? pattern);
      const a = document.createElement("a");
      a.href = data;
      a.download = safeFilename(pattern.title) + "-preview.png";
      a.click();
      announceDownload(a.download);
      setNotice("Stitch preview ready. Check your downloads.");
    } catch (e) {
      setError(message(e));
    }
  }

  function changeThread(thread: Thread, index = activeColor) {
    if (!pattern) return;
    // Swaps are replayed on every reconversion (applyThreadSwaps), so they don't count as hand edits: an unedited
    // chart stays unedited and size changes still regenerate it from the image instead of resampling the stitches.
    const o = origin.current, keepFresh = Boolean(o && !o.base && pattern.cells === o.cells && pattern.palette === o.palette);
    const replace_ = (next: Pattern) => replace(locked(next), keepFresh ? null : undefined);
    const palette = [...pattern.palette];
    const existing = palette.findIndex(t => t.code === thread.code);
    if (palette[index].code !== thread.code) threadSwaps.current.set(palette[index].code, thread);
    threadSwaps.current.delete(thread.code);
    storeSwaps(threadSwaps.current);
    if (existing >= 0 && existing !== index) {
      // Merging: the old entry stays in the palette unused; stats and exports skip unused threads.
      const cells = pattern.cells.map(c => (c === index ? existing : c));
      replace_({ ...pattern, cells, testStitched: false });
      setActiveColor(existing);
      setNotice(`Merged into DMC ${thread.code}.`);
    } else {
      palette[index] = thread;
      replace_({ ...pattern, palette, testStitched: false });
      setActiveColor(index);
      setNotice(`Now using DMC ${thread.code} ${thread.name} throughout the chart.`);
    }
    setThreadPicker(null);
  }

  // Removes every stitch of a colour, leaving bare fabric. It is a normal edit, so Undo brings the colour back; the
  // thread stays in the palette unused, like a merge, and stats and exports skip it.
  function removeColour(index = activeColor) {
    if (!pattern) return;
    const thread = pattern.palette[index];
    if (!thread) return;
    if (usedThreads.length <= 1) { setError("This is the only colour in the chart, so it can't be removed."); return; }
    commitCells(pattern.cells.map(c => (c === index ? -1 : c)));
    setActiveColor(usedThreads.find(t => t.index !== index)?.index ?? 0);
    setThreadPicker(null);
    setNotice(`Removed DMC ${thread.code} ${thread.name} from the chart. Undo brings it back.`);
  }

  // A selection only applies while it fits the current chart.
  const activeSelection = pattern && selection && selection.x + selection.w <= pattern.width && selection.y + selection.h <= pattern.height ? selection : null;
  // Hand edits never touch the border: its squares are put back (lib/cross-border lockBorder).
  const locked = (next: Pattern) => (border && pattern && hasBorder(pattern, border) ? lockBorder(next, border) : next);
  function commitCells(cells: number[]) {
    if (pattern) cells = locked({ ...pattern, cells }).cells;
    dispatch({ type: "commit", cells });
    setSaved(false);
  }
  // Opt-in: threads used fewer than `rareLimit` times take the closest thread that stays. Undo brings them back.
  function mergeRare(limit = rareLimit) {
    if (!pattern) return;
    const { cells, merged } = mergeRareColors(pattern, limit, settings.colorDistance);
    if (!merged.length) { setNotice(`Every colour has at least ${limit} stitches.`); return; }
    commitCells(cells);
    // The Thread colours number follows the threads left (set directly: changing it through the slider would reconvert
    // from the image and bring the dropped colours back).
    setSettings(s => ({ ...s, colors: flossCodes({ cells, palette: pattern.palette }).length, autoColors: false })); setDraftColors(null);
    setNotice(`Dropped ${merged.length} colour${merged.length === 1 ? "" : "s"}: ${merged.map(m => `DMC ${m.from} (${m.stitches}) → ${m.to}`).join(", ")}. Undo brings them back.`);
  }
  // A safe area keeps the outline detail it has now: later slider moves change the rest of the chart only. Protecting
  // changes no stitches, so the chart (and any edits) stays as it is.
  function protectSelection() {
    if (!pattern || !activeSelection) return;
    const { x, y, w, h } = activeSelection;
    setSettings(old => ({ ...old, safeAreas: [...(old.safeAreas ?? []), { x: x / pattern.width, y: y / pattern.height, width: w / pattern.width, height: h / pattern.height, coverage: old.coverage }] }));
    setSelection(null);
    setNotice(`Safe area ${(settings.safeAreas?.length ?? 0) + 1} keeps ${Math.round(settings.coverage * 100)}% outline detail (${w} × ${h}). Select another area to add more, or move the slider to change the rest.`);
  }
  // Flip makes a flipped copy beside the selection; flipping a floating copy flips it where it is.
  function flip(axis: "horizontal" | "vertical") {
    if (!pattern) return;
    if (floating) { setFloating({ ...floating, clip: flipClip(floating.clip, axis), ...(floating.source ? { source: flipClip(floating.source, axis) } : {}) }); return; }
    if (!activeSelection) return;
    setFloating({ clip: flipClip(copyRect(pattern.cells, pattern.width, activeSelection), axis), ...besideSelection(activeSelection, axis, pattern.width, pattern.height) });
    setNotice(`Flipped copy ready. Drag it into place, then press ${MOD_KEY}V or Paste.`);
  }
  // Replaces one colour with another thread inside the selection only (added to the palette if new). Undoable.
  function recolorSelection(from: number, thread: Thread) {
    if (!pattern || !activeSelection) return;
    const palette = [...pattern.palette];
    let to = palette.findIndex(t => t.code === thread.code);
    if (to < 0) { palette.push(thread); to = palette.length - 1; }
    if (to === from) return;
    const { x, y, w, h } = activeSelection, cells = [...pattern.cells];
    for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) { const i = row * pattern.width + col; if (cells[i] === from) cells[i] = to; }
    dispatch({ type: "replace", pattern: locked({ ...pattern, palette, cells, testStitched: false }) });
    setSaved(false);
    setNotice(`Changed to DMC ${thread.code} in the selection. Undo restores it.`);
  }
  function stitchTypeSelection(half: boolean) {
    if (!pattern || !activeSelection) return;
    dispatch({ type: "replace", pattern: locked(setStitchType(pattern, activeSelection, half)) });
    setSaved(false);
    setNotice(`Selection worked in ${half ? "half stitches" : "full crosses"}. Undo restores it.`);
  }
  // Resize lifts the selection off the chart as a copy that grows or shrinks around its centre (from the original each
  // time, so steps don't blur it); its old spot clears when it is pasted.
  function resize(step: number) {
    if (!pattern) return;
    const from = floating?.source ? floating : activeSelection && !floating ? { source: copyRect(pattern.cells, pattern.width, activeSelection), scale: 1, cut: activeSelection, clip: { w: activeSelection.w, h: activeSelection.h, cells: [] }, left: activeSelection.x, top: activeSelection.y } : null;
    if (!from?.source) return;
    const scale = Math.round(Math.max(0.1, Math.min(3, (from.scale ?? 1) + step)) * 100) / 100, clip = scaleClip(from.source, scale);
    setFloating({ clip, source: from.source, scale, cut: from.cut, overlay: true, left: from.left + Math.round((from.clip.w - clip.w) / 2), top: from.top + Math.round((from.clip.h - clip.h) / 2) });
    if (!floating) setNotice(`Resizing. Use − / + to set the size, drag it into place, then press Enter or Paste.`);
  }
  // Text tool: pastes the text straight into a corner or edge centre, inside the border if there is one (Stamp + caption:
  // the bottom row is centred in the caption strip). Space from the edge: about 7% of the chart, at least 3 squares.
  function placeText(v: "top" | "bottom", h: "left" | "center" | "right") {
    if (!pattern || !floating?.overlay) return;
    const { clip } = floating, W = pattern.width, H = pattern.height, on = border && hasBorder(pattern, border) ? border : null, g = on?.grow ?? 0;
    const pad = Math.max(3, Math.round(Math.min(W - 2 * g, H - 2 * g) * 0.07));
    const left = h === "left" ? g + pad : h === "right" ? W - g - pad - clip.w : Math.floor((W - clip.w) / 2);
    const top = v === "top" ? g + pad : on?.extra ? H - g - on.extra + Math.floor((on.extra - clip.h) / 2) : H - g - pad - clip.h;
    commitCells(pasteClip(pattern.cells, W, H, clip, Math.max(0, left), Math.max(0, top), true));
    setFloating(null);
    setNotice(`Text placed ${v} ${h === "center" ? "centre" : h}. Undo removes it.`);
  }
  function pasteFloating() {
    if (!pattern || !floating) return;
    const { clip, left, top } = floating;
    commitCells(pasteClip(floating.cut ? clearRect(pattern.cells, pattern.width, floating.cut) : pattern.cells, pattern.width, pattern.height, clip, left, top, floating.overlay));
    setFloating(null);
    const x = Math.max(0, left), y = Math.max(0, top);
    setSelection({ x, y, w: Math.max(1, Math.min(left + clip.w, pattern.width) - x), h: Math.max(1, Math.min(top + clip.h, pattern.height) - y) });
    const c = pattern.canvas, outside = c && (left < c.left || top < c.top || left + clip.w > c.left + c.width || top + clip.h > c.top + c.height);
    setNotice(outside ? `Pasted outside the ${c.width} × ${c.height} chart area (shaded edge), so the chart and PDF size will grow. Undo, then use Resize on the design to make room inside it.` : "Pasted. Undo removes it.");
  }

  // Read by the window key handler, which is registered once.
  useEffect(() => {
    keyActions.current = {
      paste: () => { if ((tool !== "select" && tool !== "text") || !floating) return false; pasteFloating(); return true; },
      cancel: () => { if (floating) setFloating(null); else setSelection(null); },
      // ⌘/Ctrl+C copies the selection (or the floating copy).
      copy: () => {
        if (!pattern || tool !== "select" || busyRef.current) return false;
        const source = floating ? { x: floating.left, y: floating.top, w: floating.clip.w, h: floating.clip.h } : activeSelection;
        if (!source) return false;
        clipboard.current = { clip: floating ? floating.clip : copyRect(pattern.cells, pattern.width, source), source };
        setNotice(`Copied ${source.w} × ${source.h} squares. Press ${MOD_KEY}V to paste.`);
        return true;
      },
      // ⌘/Ctrl+V places a floating copy; otherwise it floats the copied squares beside the selection (or the
      // place they were copied from), ready to drag, and the next ⌘/Ctrl+V pastes them.
      pasteKey: () => {
        if (!pattern || busyRef.current) return false;
        if (floating) { pasteFloating(); return true; }
        const copied = clipboard.current;
        if (!copied) return false;
        const anchor = activeSelection ?? copied.source;
        setTool("select");
        setFloating({ clip: copied.clip, ...besideSelection({ ...anchor, w: copied.clip.w, h: copied.clip.h }, "horizontal", pattern.width, pattern.height) });
        setNotice(`Copy ready. Drag it into place, then press ${MOD_KEY}V (or Enter) to paste.`);
        return true;
      },
    };
  });

  // Text tool: the typed text floats in the active colour, centred on the chart the first time, and follows every
  // edit where it was dragged to. Empty squares stay see-through, so pasting keeps the design under the letters.
  useEffect(() => {
    if (tool !== "text") return;
    let live = true;
    const timer = setTimeout(async () => {
      const p = patternRef.current;
      if (!p) return;
      if (!textTool.text.trim()) { setFloating(f => f?.overlay && !f.source ? null : f); return; }
      try {
        const mask = await fontTextMask(textTool.text, TEXT_FONTS.find(f => f.id === textTool.fontId) ?? TEXT_FONTS[0], textTool);
        if (!live || !mask.width) return;
        const color = ensureThread(p, textTool.thread), clip = { w: mask.width, h: mask.height, cells: Array.from(mask.mask, b => b ? color : -1) };
        setFloating(f => f?.overlay && !f.source ? { ...f, clip } : { clip, overlay: true, left: Math.floor((p.width - clip.w) / 2), top: Math.floor((p.height - clip.h) / 2) });
      } catch (e) { if (live) setError(message(e)); }
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [tool, textTool, textPlacement]);

  // The PDF name: the short SEO subject plus the frame size ("Blue Hair Boy - 5x7"). Uses a current SEO title when there
  // is one, else asks the model to name a small preview.
  const [titleBusy, setTitleBusy] = useState(false);
  async function fixTitle() {
    if (!pattern) return;
    setTitleBusy(true); setError("");
    try {
      let subject = seo && seo.signature === signature && designs.length === 1 ? seoSubject(seo.result.title) : "";
      if (!subject) {
        const img = document.createElement("img"); img.src = previewPng(pattern); await img.decode();
        const scale = Math.min(1, 512 / Math.max(img.width, img.height)), canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const response = await fetch("/api/pattern-name", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: canvas.toDataURL("image/png") }) });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.name) throw new Error(data?.error || "Naming failed. Please retry.");
        subject = data.name;
      }
      const title = pdfTitle(subject, pattern.canvas?.width ?? pattern.width, pattern.canvas?.height ?? pattern.height, pattern.pdfSettings?.display);
      if (!title) throw new Error("Naming failed. Please retry.");
      updateMeta({ title }); setNotice(`Pattern name set to "${title}".`);
    } catch (e) { setError(message(e)); }
    finally { setTitleBusy(false); }
  }
  function updateMeta(patch: Partial<Pattern>) {
    dispatch({ type: "meta", patch });
    setSaved(false);
  }

  return (
    <div className={expanded ? "fixed inset-0 z-[60] flex h-dvh flex-col overflow-clip bg-page" : "flex min-h-full flex-col lg:h-full"}>
      <a className="fixed -top-16 left-5 z-50 bg-card p-3 text-sm text-primary focus:top-2.5" href="#pattern-workspace">
        Skip to stitch editor
      </a>
      {embed && !expanded ? (
        <header ref={headerRef} data-drag data-traffic className="flex items-center justify-between gap-4 px-6 py-3">
          <div className="min-w-0"><strong>Edit pattern</strong><span className="text-base text-muted-foreground"> · changes go into your KDP book when you press Done</span></div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={embed.onCancel}>Cancel</Button>
            <Button disabled={!pattern || Boolean(processing)} onClick={() => pattern && embed.onDone(trimPattern(pattern), settings, source ?? embed.source)}><Check />Done</Button>
          </div>
        </header>
      ) : null}
      <ToolLayout columns={expanded ? "one" : "three"} fill className={cn("flex-1", !expanded && sideColumns(panels))}>
        <ToolSidebar aria-label="Artwork and pattern settings" hidden={expanded} {...sideProps(panels, "left")}>
          <ToolPanel title="Pattern name" meta={<><Button variant="ghost" size="sm" onClick={() => void fixTitle()} disabled={!pattern || titleBusy || Boolean(processing)} title="Short SEO name plus frame size for the PDFs, e.g. Blue Hair Boy - 5x7">
                {titleBusy ? <LoaderCircle size={14} className="animate-spin" /> : <MagicWand size={14} />} SEO title
              </Button><Button variant="ghost" size="sm" onClick={resetAll} disabled={Boolean(processing) || listing.length > 0} title={listing.length ? "Reset is for single patterns, not listings" : "Reset all settings and remove the image"}>
                <RotateCcw size={14} /> Reset
              </Button></>}>
            
            <Input
              id="pattern-title"
              maxLength={120}
              placeholder="Name your pattern…"
              value={pattern?.title ?? ""}
              disabled={!pattern}
              onChange={e => updateMeta({ title: e.target.value })}
            />
            {listing.length ? (
              <>
                <label className="mt-3.5 mb-1.5 block text-sm font-medium mt-4 block" htmlFor="listing-title">Listing name</label>
                <Input id="listing-title" maxLength={120} placeholder="Name this listing…" value={listingTitle} onChange={e => setListingTitle(e.target.value)} />
                <p className="text-sm font-normal text-muted-foreground">Used for PDF and zip filenames.</p>
              </>
            ) : null}
          </ToolPanel>
          <ToolPanel title="Your artwork">
            
            <ImageDropzone id="artwork-file" image={source} label="Upload artwork" replaceLabel="Replace artwork" disabled={Boolean(processing)} onFile={file => void importImage(file)} />
            {sourceName ? (
              <p className="mt-2 truncate text-sm font-medium text-muted-foreground" title={sourceName}>
                {sourceName}
              </p>
            ) : null}
            <button className="cursor-pointer text-sm font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50" onClick={() => void openExample()} disabled={Boolean(processing)}>
              Try the goose example 
            </button>
          </ToolPanel>
          <ToolPanel title="Pattern settings">
            
            <div className="mb-5">
              <div className="flex items-center justify-between text-sm font-medium">
                <label htmlFor="stitch-width-input">Stitches wide</label>
                <input
                  id="stitch-width-input"
                  type="number"
                  min="12"
                  max={MAX_WIDTH}
                  className={CHIP}
                  value={draftWidth ?? settings.width}
                  disabled={!ready}
                  aria-label="Stitches wide numeric input"
                  onChange={e => {
                    setDraftWidth(e.target.value);
                    const n = parseInt(e.target.value, 10);
                    if (!isNaN(n) && n >= 12 && n <= MAX_WIDTH) changeSettings({ ...settings, ...fitCanvas(n, settings.height, imageAspect()) });
                  }}
                  onBlur={() => {
                    const n = parseInt(draftWidth ?? String(settings.width), 10);
                    applyWidth(isNaN(n) ? settings.width : n);
                  }}
                />
              </div>
              <div className="my-2.5">
                <ElasticSlider
                  min={12}
                  max={MAX_WIDTH}
                  step={1}
                  value={draftWidth ? parseInt(draftWidth, 10) || settings.width : settings.width}
                  onValueChange={v => applyWidth(v)}
                  disabled={!ready}
                  aria-label="Stitches wide slider"
                />
              </div>
              <div className="flex items-center justify-between text-sm font-medium">
                <label htmlFor="stitch-height-input">Stitches tall</label>
                <input
                  id="stitch-height-input"
                  type="number"
                  min="12"
                  max={MAX_HEIGHT}
                  placeholder="Auto"
                  className={CHIP}
                  value={settings.height ?? ""}
                  disabled={!ready}
                  onChange={e => {
                    const n = parseInt(e.target.value, 10);
                    if (!e.target.value) changeSettings({ ...settings, height: undefined });
                    else if (n >= 12) changeSettings({ ...settings, ...fitCanvas(settings.width, n) });
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-sm font-medium">
                <label htmlFor="size-fabric">Fabric &amp; finished size</label>
              </div>
              <div className="[&>div]:my-1.5 [&>div>span:first-child]:w-[3.6em] [&>div>input]:w-[3.6em] [&>div>input]:min-w-0 [&>div>input]:flex-1">
                <div className={PRESET_ROW}>
                  <label htmlFor="size-unit">Units</label>
                  <Select id="size-unit" size="sm" width="auto" value={measurementUnit} onChange={e => changeMeasurementUnit(e.target.value as MeasurementUnit)}>
                    <option value="in">Inches (in)</option>
                    <option value="cm">Centimetres (cm)</option>
                  </Select>
                </div>
                <div className={PRESET_ROW}>
                  <span>Fabric</span>
                  <FabricCountInput id="size-fabric" className={CHIP} style={{ width: "4em", flex: "none" }} value={pendingFabric ?? pattern?.fabricCount ?? 14} disabled={!pattern} onCommit={fabricCount => { setPendingFabric(fabricCount); setSizeState("pending"); }} />
                  <span>count</span>
                </div>
                {(["hoop", "frame"] as const).map(kind => (
                  <div key={kind} className={PRESET_ROW} aria-label={`${DISPLAY_NAMES[kind]} it will be displayed in`}>
                    <span>{DISPLAY_NAMES[kind]}</span>
                    {FRAME_PRESETS.filter(f => f.kind === kind).map(f => (
                      <button key={f.label} type="button" className={`${PRESET} ${display?.kind === kind && display.width === f.width && display.height === f.height ? PRESET_ON : ""}`} style={measurementUnit === "cm" ? { flex: "1 0 auto" } : undefined} disabled={!ready}
                        onClick={() => selectDisplay(kind, f.width, f.height)}>
                        {measurementUnit === "in" ? f.label : kind === "hoop" ? sizeNumber(f.width) : `${sizeNumber(f.width)}×${sizeNumber(f.height)}`}
                      </button>
                    ))}
                  </div>
                ))}
                <div className={PRESET_ROW}>
                  <select className={SELECT_CHIP} aria-label="Custom frame or hoop" disabled={!ready} value={customDisplay.kind} onChange={e => selectCustom({ ...customDisplay, kind: e.target.value as DisplayKind })}>
                    <option value="frame">Frame</option>
                    <option value="hoop">Hoop</option>
                  </select>
                  <input type="number" min={fromInches(2, measurementUnit)} step="any" placeholder={customDisplay.kind === "hoop" ? `Ø ${measurementUnit}` : "W"} className={CHIP} disabled={!ready} value={customDisplay.width} onChange={e => selectCustom({ ...customDisplay, width: e.target.value })} aria-label={customDisplay.kind === "hoop" ? `Hoop size in ${unitName}` : `Custom width in ${unitName}`} />
                  {customDisplay.kind !== "hoop" && <>×<input type="number" min={fromInches(2, measurementUnit)} step="any" placeholder="H" className={CHIP} disabled={!ready} value={customDisplay.height} onChange={e => selectCustom({ ...customDisplay, height: e.target.value })} aria-label={`Custom height in ${unitName}`} /></>}
                </div>
                {/* One Apply for fabric and size together: picking only selects, so a highlighted option is never half applied. */}
                <Button size="sm" className="mt-2 w-full" disabled={!ready || Boolean(busy) || sizeState !== "pending"} onClick={applySize}>
                  {sizeState === "applying" ? "Applying…" : sizeState === "pending" ? "Apply fabric & size" : "Applied"}
                </Button>
                {sizeState === "pending" && <p className="mt-1 text-xs font-medium text-primary" role="status">Not applied yet: press Apply to change the chart.</p>}
                {applied && <p className="mt-1 text-xs text-muted-foreground" role="status">Chart now: {`${applied.chartWidth} × ${applied.chartHeight} stitches, ${sizeLabel(applied.chartInchesWidth)} × ${sizeLabel(applied.chartInchesHeight)} on ${pattern?.fabricCount} ct.`}</p>}
              </div>
              {display && <p className="text-sm font-normal text-muted-foreground" role="status">For a {display.kind === "hoop" ? `${sizeLabel(display.width)} hoop` : `${sizeNumber(display.width)}×${sizeLabel(display.height)} ${DISPLAY_NAMES[display.kind].toLowerCase()}`}: finished design {`${sizeLabel(Number(sizeInches.width))} × ${sizeLabel(Number(sizeInches.height))}`} on {pattern?.fabricCount ?? 14} ct ({settings.width}{settings.height ? ` × ${settings.height}` : ""} stitches){display.kind === "hoop" ? ", a round design fills the hoop" : ""}.</p>}
              {pattern && (() => {
                // The PDF cover's line, worked out the same way (farthest stitch for hoops), so the editor and PDF agree.
                const p = trimPattern(pattern), st = patternStats(p), over = p.pdfSettings?.stitchingOver ?? 1;
                const span = hoopSpan(p), fit = frameFit(st.chartWidth, st.chartHeight, p.fabricCount, over, span, p.pdfSettings?.display);
                // The warning still uses the farthest stitch: a picked hoop that the corners reach past is flagged.
                const stockHoop = frameFit(st.chartWidth, st.chartHeight, p.fabricCount, over, span).hoop;
                const fitsHoop = display?.kind === "hoop" && stockHoop && stockHoop > display.width ? Math.floor(settings.width * (display.width - HOOP_PAD) * p.fabricCount / over / span) : 0;
                return <p className="text-sm font-normal text-muted-foreground" role="status">PDF cover: {fit.text}.{fitsHoop ? ` The design is not round: its farthest stitches reach past the ${sizeLabel(display!.width)} hoop's margin. Set ${fitsHoop} stitches wide to fit it.` : ""}</p>;
              })()}
              {(() => { const warning = oversizeWarning(pattern?.canvas?.width ?? pattern?.width ?? settings.width, pattern?.canvas?.height ?? pattern?.height ?? settings.height); return warning && <p className="text-sm font-normal text-muted-foreground" role="status">{warning}</p>; })()}
            </div>
            <div className="mb-5">
              <div className="flex items-center justify-between text-sm font-medium">
                <label htmlFor="thread-count-input">Thread colours</label>
                <input
                  id="thread-count-input"
                  type="number"
                  min="1"
                  max="150"
                  className={CHIP}
                  value={draftColors ?? settings.colors}
                  disabled={!ready}
                  aria-label="Thread colours numeric input"
                  onChange={e => {
                    setDraftColors(e.target.value);
                    const n = parseInt(e.target.value, 10);
                    if (!isNaN(n) && n >= 1 && n <= 150) changeSettings({ ...settings, colors: n, autoColors: false });
                  }}
                  onBlur={() => {
                    if (draftColors === null) return;
                    const n = parseInt(draftColors, 10);
                    applyColors(isNaN(n) ? settings.colors : n);
                  }}
                />
              </div>
              <div className="my-2.5">
                <ElasticSlider
                  min={1}
                  max={150}
                  step={1}
                  value={draftColors ? parseInt(draftColors, 10) || settings.colors : settings.colors}
                  onValueChange={v => applyColors(v)}
                  disabled={!ready}
                  aria-label="Thread colours slider"
                />
              </div>
              <div className={PRESET_ROW}>
                <span>Presets:</span>
                {COLOR_PRESETS.map(c => (
                  <button
                    key={c}
                    type="button"
                    className={`${PRESET} ${settings.colors === c ? PRESET_ON : ""}`}
                    disabled={!ready}
                    onClick={() => applyColors(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
              {/* Rare colours: each one still costs the buyer a whole skein; dropping gives its stitches the closest kept colour. */}
              {pattern && (
                <div className={PRESET_ROW} title="Colours used for only a few stitches: the buyer still buys a whole skein">
                  <span><strong className="text-foreground">{quality?.rare ?? 0}</strong> colours under</span>
                  <input type="number" min="1" max="500" className={CHIP} style={{ width: "3.5em", flex: "none" }} aria-label="Fewest stitches a colour should have" value={rareLimit} onChange={e => setRareLimit(Math.max(1, Math.min(500, Number(e.target.value) || 1)))} />
                  <span>stitches</span>
                  <button type="button" className={PRESET} disabled={!ready || !quality?.rare} onClick={() => mergeRare()}>
                    {quality?.rare ? `Drop ${quality.rare} rare colour${quality.rare === 1 ? "" : "s"}` : "None to drop"}
                  </button>
                </div>
              )}
              <h3 className="mt-3.5 mb-1.5 block text-sm font-medium">Colour matching</h3>
              <div className="flex items-center justify-between text-sm font-medium">
                <label htmlFor="sampling-select">Image sampling</label>
                <select id="sampling-select" className={SELECT_CHIP} disabled={!ready}
                  value={settings.sampling??"auto"}
                  onChange={e=>changeSettings({...settings,sampling:e.target.value as ConversionSettings["sampling"]})}>
                  <option value="auto">Automatic</option>
                  <option value="photo">Photograph</option>
                  <option value="artwork">Flat artwork / text</option>
                </select>
              </div>
              <div className="flex items-center justify-between text-sm font-medium">
                <label htmlFor="color-distance-select">Colour distance</label>
                <select id="color-distance-select" className={SELECT_CHIP} disabled={!ready}
                  value={settings.colorDistance??"oklab"}
                  onChange={e=>changeSettings({...settings,colorDistance:e.target.value as ConversionSettings["colorDistance"]})}>
                  <option value="oklab">OKLab (natural)</option>
                  <option value="ciede2000">CIEDE2000</option>
                  <option value="bt709">Euclidean (BT.709)</option>
                  <option value="rgb">Euclidean (RGB)</option>
                </select>
              </div>
              <div className="flex items-center justify-between text-sm font-medium" style={{marginTop:"8px"}}>
                <label htmlFor="dithering-select">Dithering style</label>
                <select
                  id="dithering-select"
                  className={SELECT_CHIP}
                  style={{width:"auto",padding:"2px 6px",fontSize:"0.8rem",cursor:"pointer"}}
                  disabled={!ready}
                  value={settings.dithering??"none"}
                  onChange={e=>changeSettings({...settings,dithering:e.target.value as ConversionSettings["dithering"]})}
                >
                  <option value="none">None</option>
                  <option value="classic">Classic (Floyd-Steinberg)</option>
                  <option value="floyd-steinberg">Floyd-Steinberg (tuned)</option>
                  <option value="atkinson">Atkinson</option>
                  <option value="jarvis">Jarvis</option>
                  <option value="stucki">Stucki</option>
                  <option value="sierra">Sierra</option>
                </select>
              </div>
              {settings.dithering && settings.dithering !== "none" && settings.dithering !== "auto" && settings.dithering !== "classic" ? (
                <>
                  <div className="flex items-center justify-between text-sm font-medium"><label>Dithering strength</label><span className={CHIP}>{Math.round((settings.ditherStrength ?? .65) * 100)}%</span></div>
                  <div className="my-2.5"><ElasticSlider min={10} max={100} step={5} value={Math.round((settings.ditherStrength ?? .65) * 100)} onValueChange={v => changeSettings({ ...settings, ditherStrength: v / 100 })} disabled={!ready} aria-label="Dithering strength" /></div>
                </>
              ) : null}
              <label className="mt-3.5 flex items-center gap-2.5 text-sm font-medium" style={{marginTop:"8px"}}>
                <input id="blending-check" type="checkbox" disabled={!ready} checked={Boolean(settings.blends && settings.blendStrands)}
                  onChange={e=>changeSettings({...settings,blends:e.target.checked,blendStrands:e.target.checked})} />
                <span>Blend 2 threads (smoothest)</span>
              </label>
              {settings.blends && settings.blendStrands ? (
                <>
                  <div className="flex items-center justify-between text-sm font-medium"><label>Max blends</label><span className={CHIP}>{settings.maxBlends ?? "All"}</span></div>
                  <div className="my-2.5" title="At most this many 2-thread blends in the key, most useful first. Fewer = shorter key, slightly less smooth."><ElasticSlider min={0} max={32} step={1} value={settings.maxBlends ?? 32} onValueChange={v => changeSettings({ ...settings, maxBlends: v })} disabled={!ready} aria-label="Max blends" /></div>
                </>
              ) : null}
              {settings.lockedColors?.length || settings.excludedColors?.length ? (
                <p className="text-sm font-normal text-muted-foreground" role="status">
                  {settings.lockedColors?.length ? `Locked: DMC ${settings.lockedColors.join(", ")}. ` : ""}
                  {settings.excludedColors?.length ? `Excluded: DMC ${settings.excludedColors.join(", ")}. ` : ""}
                  <button type="button" className="cursor-pointer text-sm font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50" disabled={!ready} onClick={() => changeSettings({ ...settings, lockedColors: undefined, excludedColors: undefined })}>Clear</button>
                </p>
              ) : null}
            </div>
            <h3 className="mt-3.5 mb-1.5 block text-sm font-medium">Outline</h3>
            <div className="mb-5">
              <div className="flex items-center justify-between text-sm font-medium">
                <label>Outline detail</label>
                <span className={CHIP}>{Math.round(settings.coverage * 100)}%</span>
              </div>
              <div className="my-2.5">
                <ElasticSlider
                  min={5}
                  max={90}
                  step={1}
                  value={Math.round(settings.coverage * 100)}
                  onValueChange={v => changeSettings({ ...settings, coverage: v / 100 })}
                  disabled={!ready || !source}
                  aria-label="Outline detail slider"
                />
              </div>
              <div className={PRESET_ROW}>
                {OUTLINE_PRESETS.map(preset => (
                  <button
                    key={preset.value}
                    type="button"
                    className={`${PRESET} ${Math.round(settings.coverage * 100) === preset.value ? PRESET_ON : ""}`}
                    disabled={!ready || !source}
                    onClick={() => changeSettings({ ...settings, coverage: preset.value / 100 })}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {outlineChange ? <p className="text-sm font-normal text-muted-foreground" role="status">{outlineChange}</p> : null}
              <Button variant="outline" size="sm" fullWidth disabled={!ready || !source || !activeSelection} onClick={protectSelection}><Lock size={15} />{settings.safeAreas?.length ? "Add another safe area" : "Protect selected area"}</Button>
              {settings.safeAreas?.map((a, i) => (
                <div key={i} className="flex items-center justify-between gap-2 text-base">
                  <span>Safe area {i + 1} · {pattern ? `${Math.round(a.width * pattern.width)} × ${Math.round(a.height * pattern.height)}` : ""} · keeps {Math.round(a.coverage * 100)}%</span>
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove safe area ${i + 1}`} title="Remove" disabled={!ready} onClick={() => changeSettings({ ...settings, safeAreas: settings.safeAreas!.filter((_, j) => j !== i) })}><Trash2 /></Button>
                </div>
              ))}
            </div>
            <div className="mb-5">
              <div className="flex items-center justify-between text-sm font-medium">
                <label>Outline strength</label>
                <span className={CHIP}>{outlineStrength ? `${outlineStrength}/10` : "Off"}</span>
              </div>
              <div className="my-2.5">
                <ElasticSlider
                  min={0}
                  max={10}
                  step={1}
                  value={outlineStrength}
                  onValueChange={v => changeSettings({ ...settings, outlineBoost: v })}
                  disabled={!ready || !source}
                  aria-label="Outline strength slider"
                />
              </div>
              <div className={PRESET_ROW}>
                {OUTLINE_STRENGTH_PRESETS.map(preset => (
                  <button
                    key={preset.value}
                    type="button"
                    className={`${PRESET} ${outlineStrength === preset.value ? PRESET_ON : ""}`}
                    disabled={!ready || !source}
                    onClick={() => changeSettings({ ...settings, outlineBoost: preset.value })}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </ToolPanel>
          {(() => {
            const onChart = border && pattern && hasBorder(pattern, border) ? border : null;
            return (
              <ToolPanel title="Border" meta={onChart ? CROSS_STYLES.find(f => f.id === onChart.style)?.label : "None"}>
                <div className="flex items-center justify-between text-sm font-medium">
                  <label htmlFor="border-width">Band width (stitches)</label>
                  <input id="border-width" type="number" min={1} max={20} className={CHIP} value={borderWidth} disabled={!ready}
                    onChange={e => setBorderWidth(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                    onBlur={() => { if (onChart && onChart.width !== borderWidth) applyBorder(onChart.style); }} />
                </div>
                <label className="flex items-center justify-between text-sm font-medium">
                  <span>Space around the design</span>
                  <Switch checked={borderPad} disabled={!ready} onCheckedChange={(pad: boolean) => { setBorderPad(pad); if (onChart) applyBorder(onChart.style, { pad }); }} aria-label="Space between border and design" />
                </label>
                <div className="grid gap-1 text-sm font-medium">Colour
                  <ThreadSwatches label="Border colour" value={borderThread} threads={pattern?.palette ?? []} disabled={!ready} onChange={thread => { setBorderThread(thread); if (onChart) applyBorder(onChart.style, { thread }); }} />
                </div>
                <div className="grid grid-cols-3 gap-2" role="group" aria-label="Border style">
                  {CROSS_STYLES.map(f => (
                    <button key={f.id} type="button" title={f.blurb} aria-pressed={onChart?.style === f.id} disabled={!ready || !pattern || Boolean(busy)} onClick={() => applyBorder(f.id)}
                      className={`grid justify-items-center gap-1 rounded-control border p-1.5 text-center text-xs disabled:opacity-50 ${choice(onChart?.style === f.id)}`}>
                      <BorderSwatch style={f.id} />{f.label}
                    </button>
                  ))}
                </div>
                <Button variant="outline" size="sm" disabled={!onChart || Boolean(busy)} onClick={takeOffBorder}>Remove border</Button>
                <p className="text-sm text-muted-foreground">The chart grows by the border, so the design is never cut. Space off: the border sits right against the stitches. Size and colour changes keep it.</p>
              </ToolPanel>
            );
          })()}
          {/* Hidden for now; strands and notes still save with the pattern (fabric is set in Fabric & finished size). */}
          <Disclosure hidden variant="frame" summary="Fabric & notes">
            <div className="flex flex-col gap-4 pt-5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="strands" className="mt-3.5 mb-1.5 block text-sm font-medium">
                  Thread strands
                </label>
                <select
                  id="strands"
                  value={pattern?.strands ?? 2}
                  disabled={!pattern}
                  onChange={e => updateMeta({ strands: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 5, 6].map(v => (
                    <option key={v} value={v}>
                      {v} strands
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <label className="mt-3.5 mb-1.5 block text-sm font-medium" htmlFor="notes">
              Project notes <span className="pl-1 font-normal text-muted-foreground">optional</span>
            </label>
            <textarea
              id="notes"
              rows={3}
              maxLength={3000}
              placeholder="Finishing instructions, fabric colour…"
              value={pattern?.notes ?? ""}
              disabled={!pattern}
              onChange={e => updateMeta({ notes: e.target.value })}
            />
            <label className="mt-3.5 flex items-center gap-2.5 text-sm font-medium">
              <input
                type="checkbox"
                checked={pattern?.testStitched ?? false}
                disabled={!pattern}
                onChange={e => updateMeta({ testStitched: e.target.checked })}
              />
              <span>I have test-stitched this design</span>
            </label>
            </div>
          </Disclosure>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,156px),1fr))] gap-2.5">
            <Button
              variant="outline"
              size="sm"
              fullWidth
              disabled={!pattern || Boolean(processing)}
              onClick={saveProject}
            >
              <FileJson />
              Save backup
            </Button>
            <Button
              variant="outline"
              size="sm"
              fullWidth
              disabled={Boolean(processing)}
              onClick={() => projectInput.current?.click()}
            >
              <FolderOpen />
              Open project
            </Button>
            <input
              ref={projectInput}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              aria-label="Open project file"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) void importProject(file);
              }}
            />
          </div>
        </ToolSidebar>
        <ToolWorkspace canvas id="pattern-workspace" aria-label="Pattern workspace" className="max-lg:order-first">
          {expanded ? null : <SideHandles panels={panels} />}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {error ? (
              <Alert variant="error" onDismiss={() => setError("")}>{error}</Alert>
            ) : null}
            <div className="relative flex min-h-0 flex-1 flex-col" aria-busy={Boolean(processing)}>
              <CanvasToolbar className="justify-between gap-2 sm:flex-nowrap" inert={Boolean(processing)}>
                <div className="flex min-w-0 items-center gap-1" aria-label="Editing tools">
                  {TOOLS.map(t => (
                    <Button
                      key={t.id}
                      variant={tool === t.id ? "secondary" : "ghost"}
                      size="icon"
                      aria-label={t.label}
                      title={`${t.label} (${t.key})`}
                      aria-keyshortcuts={t.key}
                      aria-pressed={tool === t.id}
                      onClick={() => setTool(t.id)}
                      disabled={!pattern || Boolean(processing)}
                    >
                      <t.icon />
                    </Button>
                  ))}
                  {tool === "paint" || tool === "erase" ? (
                    <Select className="ml-1 h-8 w-auto px-2 text-base" aria-label="Brush size" title="Brush size" value={brush} onChange={e => setBrush(Number(e.target.value))} disabled={Boolean(processing)}>
                      {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}×{n}</option>)}
                    </Select>
                  ) : null}
                  <span className="mx-1.5 block h-5 w-px shrink-0 bg-border" />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Undo"
                    title="Undo (Ctrl / Cmd Z)"
                    onClick={() => dispatch({ type: "undo" })}
                    disabled={!history.past.length || Boolean(processing)}
                  >
                    <Undo2 />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Redo"
                    title="Redo"
                    onClick={() => dispatch({ type: "redo" })}
                    disabled={!history.future.length || Boolean(processing)}
                  >
                    <Redo2 />
                  </Button>
                </div>
                <Button variant="ghost" size="sm" className="ml-auto shrink-0" aria-pressed={expanded} onClick={() => setExpanded(value => !value)}>
                  {expanded ? <Minimize /> : <Maximize />}{expanded ? "Exit full view" : "Expand canvas"}
                </Button>
              </CanvasToolbar>
              {pattern && tool === "text" ? (
                <TextToolPanel value={textTool} onChange={setTextTool} placed={Boolean(floating?.overlay)} onPlaceAt={placeText} onPlaceAgain={() => setTextPlacement(n => n + 1)}
                  threads={pattern.palette} disabled={Boolean(processing)} />
              ) : null}
              {pattern ? (
                <StitchCanvas
                  selection={activeSelection}
                  onSelect={setSelection}
                  floating={floating}
                  onFloatingChange={setFloating}
                  onFlip={flip}
                  onResize={resize}
                  onPasteFloating={pasteFloating}
                  onRecolorSelection={recolorSelection}
                  safeAreas={settings.safeAreas?.map(a => ({ x: Math.round(a.x * pattern.width), y: Math.round(a.y * pattern.height), w: Math.round(a.width * pattern.width), h: Math.round(a.height * pattern.height) }))}
                  onProtectSelection={source ? protectSelection : undefined}
                  onStitchType={stitchTypeSelection}
                  disabled={Boolean(processing)}
                  pattern={pattern}
                  mode={mode}
                  grid={grid}
                  background={background}
                  tool={tool}
                  brush={brush}
                  color={Math.min(activeColor, pattern.palette.length - 1)}
                  fitKey={`${pattern.width}x${pattern.height}-${viewKey}`}
                  onCommit={commitCells}
                  onPick={c => {
                    setActiveColor(c);
                    setTool("paint");
                    setNotice(`Picked DMC ${pattern.palette[c].code}. Paint is ready with this colour.`);
                  }}
                />
              ) : (
                <div className="relative flex h-[55svh] min-h-[440px] flex-1 touch-none items-center justify-center overflow-hidden rounded-panel bg-card shadow-panel select-none lg:h-auto lg:min-h-0 [&>canvas]:absolute [&>canvas]:inset-0 [&>canvas]:block [&>canvas]:touch-none">
                  <div className="m-auto px-5 py-10 text-center text-muted-foreground [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-medium [&_h2]:text-foreground [&_svg]:mx-auto [&_svg]:mb-4">
                    <ImagePlus size={32} />
                    <h2>{ready ? "Your next pattern starts here" : "Opening your studio…"}</h2>
                    <p>{ready ? "Upload artwork or try the goose example." : "Preparing a small two-colour example."}</p>
                  </div>
                </div>
              )}
              {processing ? (
                <div className="pointer-events-none absolute top-14 right-3 z-40 flex max-w-[calc(100%-24px)] items-center gap-2 text-sm font-semibold text-primary [&_button]:pointer-events-auto" role="status" aria-live="polite" aria-atomic="true">
                  <LoaderCircle className="animate-spin" size={20} />
                  <span>{processing}…</span>
                  {/AI listing photo|bundle photo/.test(busy ?? "") ? <Button variant="outline" size="sm" onClick={() => void import("@/lib/ai-mockup").then(m => m.stopAiMockups())}><X />Skip</Button> : null}
                </div>
              ) : null}
              {notice && !processing ? (
                <div className="absolute top-[68px] left-1/2 z-[6] flex max-w-[min(560px,calc(100%-32px))] -translate-x-1/2 items-center gap-2.5 rounded-control bg-foreground py-2 pr-2.5 pl-3.5 text-sm font-medium text-background shadow-lift [&_button]:grid [&_button]:cursor-pointer [&_button]:place-items-center [&_button]:p-0.5 [&_button]:opacity-80" role="status" aria-live="polite">
                  <span>{notice}</span>
                  <button type="button" onClick={() => setNotice("")} aria-label="Dismiss message"><X size={14} /></button>
                </div>
              ) : null}
            </div>
          </div>
        </ToolWorkspace>
        <ToolSidebar aria-label="Pattern details, display and exports" hidden={expanded} {...sideProps(panels, "right")}>
          <ToolPanel title="Canvas view">
                <Tabs id="canvas-mode" panels={false} value={mode} onValueChange={setMode} items={(["stitches", "blocks", "symbols"] as const).map(v => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))} />
                <Tabs id="stitch-style" panels={false} value={stitchStyle} onValueChange={setStitchStyle} items={STITCH_STYLES.map(item => ({ value: item.id, label: item.label }))} />
                <div className="flex items-center gap-1">
                  <div className="flex items-center gap-1 px-1.5" role="group" aria-label="Canvas background">
                    {CANVAS_BACKGROUNDS.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        className={`relative size-[22px] cursor-pointer rounded-full border border-input transition-transform after:absolute after:-inset-1.5 after:content-[''] hover:scale-110 ${background === item.id ? "shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--primary)]" : ""}`}
                        style={{ background: CANVAS_SURFACES[item.id].paper }}
                        aria-pressed={background === item.id}
                        aria-label={`${item.label} canvas background`}
                        title={`${item.label} background: check pale and dark threads`}
                        onClick={() => chooseBackground(item.id)}
                      />
                    ))}
                  </div>
                </div>
          </ToolPanel>
          <ToolPanel title="Export">
            <p className="text-base text-muted-foreground">{customListing ? "Zip photos: the 3 covers, mockups, infographics and the custom order guide." : designs.length > 1 ? "Zip photos: bundle AI photo, mockups, infographics and the one-zip order guide." : "Zip photos: AI hero, mockups, infographics and the instant-download order guide."}</p>
            <Button fullWidth disabled={!listingReady || Boolean(processing)} onClick={exportAll}>
              <Download />
              Download everything (.zip)
            </Button>
            <Button variant="outline" fullWidth disabled={!listingReady || Boolean(processing)} onClick={() => exportPdf("colour")}>
              <Download />
              Download colour PDF
            </Button>
            <Button variant="outline" fullWidth disabled={!listingReady || Boolean(processing)} onClick={() => exportPdf("bw")}>
              <Download />
              Download black & white PDF
            </Button>
            <Button variant="outline" fullWidth disabled={!stats?.total || Boolean(processing)} onClick={() => void exportVideo()}>
              <Video /> Download square video
            </Button>
            <Button variant="outline" fullWidth disabled={!stats?.total || Boolean(processing)} onClick={() => void exportVideo(true)}>
              <Video /> Download 9:16 video
            </Button>
            <p className="text-xs">Square 1080 × 1080 · 9:16 1080 × 1920 scrolling pages (12 s) · MP4 or WebM. Pauses while you are on another tab.</p>
            <Button variant="outline" fullWidth disabled={!stats?.total || Boolean(processing)} onClick={exportPng}>
              <ImagePlus />
              Save preview image
            </Button>
            <Disclosure variant="inline" summary="Listing tools">
              <div className="flex flex-col gap-4 pt-5">
            <SeoPanel intro="Title, description and 13 tags." seo={seo?.result ?? null} stale={Boolean(seo && seo.signature !== signature)} busy={seoBusy} disabled={!listingReady || Boolean(processing)} filename={`${safeFilename(exportName)}-etsy-seo.txt`} saved={savedKeywords} onSavedChange={setSavedKeywords} onGenerate={() => void generateSeo()} />
            <AiPhotoPanel pattern={exportPattern && stats?.total ? exportPattern : null} designs={exportDesigns} disabled={Boolean(processing)} onError={setError} />
            {exportPattern && stats?.total ? <MockupPanel pattern={exportPattern} source={source} disabled={Boolean(processing)} onError={setError} /> : null}
            {exportPattern && stats?.total ? <TemplateMockupPanel designs={[exportPattern]} disabled={Boolean(processing)} onError={setError} /> : null}
              </div>
            </Disclosure>
            {pattern ? (
              <PdfOptions
                pattern={pattern}
                onChange={pdfSettings =>
                  updateMeta({
                    pdfSettings,
                    testStitched:
                      pdfSettings.stitchingOver === pattern.pdfSettings?.stitchingOver
                        ? pattern.testStitched
                        : false,
                  })
                }
              />
            ) : null}
          </ToolPanel>
          <ToolPanel title="Your pattern">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 [&_h1]:text-lg [&_h1]:font-semibold [&_h1]:tracking-tight">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground [&_strong]:mr-1 [&_strong]:font-medium [&_strong]:text-foreground [&_strong]:tabular-nums" aria-label="Pattern details">
                <span>
                  <strong>{stats?.total ?? "—"}</strong> crosses
                </span>
                <span>
                  <strong>{stats?.usedColors ?? "—"}</strong> colours
                </span>
                <span title="The chart canvas, including any unstitched padding">
                  <strong>{stats ? `${stats.chartWidth} × ${stats.chartHeight}` : "—"}</strong> chart · {stats ? `${sizeNumber(stats.chartInchesWidth)} × ${sizeLabel(stats.chartInchesHeight)}` : "—"} on {pattern?.fabricCount ?? 14}-count
                </span>
                <span title="Bounds of the stitched subject inside the chart">
                  <strong>{stats ? `${stats.width} × ${stats.height}` : "—"}</strong> stitched · {stats ? `${sizeNumber(stats.inchesWidth)} × ${sizeLabel(stats.inchesHeight)}` : "—"}
                </span>
                {stats ? (
                  <Disclosure style={{ gridColumn: "1 / -1" }} summary="Size on each fabric">
                    <table className="text-sm font-normal text-muted-foreground" style={{ width: "100%" }}>
                      <thead><tr><th style={{ textAlign: "left" }}>Fabric</th><th style={{ textAlign: "left" }}>Pattern size ({measurementUnit})</th></tr></thead>
                      <tbody>
                        {fabricCountsWith(FABRIC_COUNTS, pattern?.fabricCount ?? 14).map(count => {
                          const over = pattern?.pdfSettings?.stitchingOver ?? 1, current = count === pattern?.fabricCount;
                          return <tr key={count} style={current ? { fontWeight: 600 } : undefined}><td>{count}-count{current ? " (current)" : ""}</td><td style={{ whiteSpace: "nowrap" }}>{sizeNumber(stats.chartWidth * over / count)} × {sizeNumber(stats.chartHeight * over / count)}</td></tr>;
                        })}
                      </tbody>
                    </table>
                  </Disclosure>
                ) : null}
                <span title="Single stitches with no same-colour neighbour, and colour changes along rows">
                  <strong>{quality?.isolated ?? "—"}</strong> lone stitches · <strong>{quality?.changes ?? "—"}</strong> thread changes
                </span>
              </div>
              {!embed && <span className="flex items-center gap-2 text-sm font-medium whitespace-nowrap text-muted-foreground">
                <span className={`size-1.5 rounded-full bg-input ${saved ? "bg-primary" : ""}`} />
                {saved ? "Saved in this browser" : "Unsaved changes"}
              </span>}
              {!embed && pattern ? <SaveToAccount pattern={pattern} cloudId={cloudId} onSaved={setCloudId} /> : null}
            </div>
          </ToolPanel>
          {pattern && usedThreads.length ? (
            <ToolPanel title="Thread colours">
              <div className="relative flex flex-col items-stretch gap-2.5" inert={Boolean(processing)} aria-label="Thread colours in this pattern">
                <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground"><Palette size={15} /> {flossCount} {flossCount === 1 ? "thread" : "threads"}{blendCount ? ` + ${blendCount} ${blendCount === 1 ? "blend" : "blends"}` : ""}</span>
                <div className="flex flex-wrap gap-1.5">
                  {usedThreads.map(({ thread, index, count }) => (
                    <button
                      key={`${thread.code}-${index}`}
                      type="button"
                      className={`flex shrink-0 cursor-pointer flex-col items-center gap-0.5 rounded-sm border border-transparent p-0.5 hover:bg-muted ${activeColor === index ? "border-primary bg-muted" : ""}`}
                      aria-pressed={activeColor === index}
                      title={`DMC ${thread.code} ${thread.name} · ${count} ${thread.half ? "half stitches" : "crosses"}`}
                      onClick={() => {
                        if (activeColor === index) setThreadPicker(threadPicker === "bar" ? null : "bar");
                        else { setActiveColor(index); setThreadPicker(null); }
                      }}
                    >
                      <span className="grid h-6 w-[30px] place-items-center rounded-sm text-[11px] font-semibold shadow-[inset_0_0_0_1px_rgb(0_0_0/.14)]" style={{ backgroundColor: thread.hex, ...(thread.half ? { backgroundImage: "linear-gradient(to top right, transparent 46%, rgba(255,255,255,.9) 47%, rgba(255,255,255,.9) 53%, transparent 54%)" } : {}) }}>
                        <span style={{ color: thread.rgb[0] * .299 + thread.rgb[1] * .587 + thread.rgb[2] * .114 > 150 ? "#1f2723" : "#fff" }}>{symbolText(index)}</span>
                      </span>
                      <span className="text-[11px] leading-none font-medium text-muted-foreground tabular-nums">{thread.code}</span>
                    </button>
                  ))}
                </div>
                {pattern.palette[activeColor] ? (
                  <div className="relative flex flex-wrap items-stretch gap-1.5">
                    <button
                      type="button"
                      className="flex flex-[1_1_100%] cursor-pointer items-center gap-2 rounded-control border bg-card px-2.5 py-1.5 text-left hover:bg-muted aria-expanded:bg-muted"
                      aria-expanded={threadPicker === "bar"}
                      aria-haspopup="dialog"
                      onClick={() => setThreadPicker(threadPicker === "bar" ? null : "bar")}
                    >
                      <span className="size-5 shrink-0 rounded-sm shadow-[inset_0_0_0_1px_rgb(0_0_0/.14)]" style={{ backgroundColor: pattern.palette[activeColor].hex }} />
                      <span className="flex min-w-0 flex-col leading-tight [&_strong]:text-sm [&_strong]:font-semibold [&_span]:text-xs [&_span]:text-muted-foreground"><strong>DMC {pattern.palette[activeColor].code}</strong><span>{pattern.palette[activeColor].name}</span></span>
                      <span className="flex items-center gap-0.5 text-xs font-semibold whitespace-nowrap text-primary">Change <ChevronDown size={14} /></span>
                    </button>
                    <button
                      type="button"
                      className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-control border bg-card px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-destructive hover:border-destructive hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-45"
                      title={`Remove every DMC ${pattern.palette[activeColor].code} stitch from the chart`}
                      aria-label={`Remove DMC ${pattern.palette[activeColor].code} ${pattern.palette[activeColor].name} from the chart`}
                      disabled={Boolean(processing) || usedThreads.length <= 1}
                      onClick={() => removeColour()}
                    >
                      <Trash2 size={15} /> Remove
                    </button>
                    <button
                      type="button"
                      className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-control border bg-card px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-destructive hover:border-destructive hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-45"
                      aria-pressed={Boolean(settings.lockedColors?.includes(pattern.palette[activeColor].code))}
                      title="Keep this thread whenever the chart is regenerated, e.g. for eyes, lettering or markings"
                      disabled={Boolean(processing) || !source}
                      onClick={() => { const code = pattern.palette[activeColor].code, locked = settings.lockedColors ?? []; changeSettings({ ...settings, lockedColors: locked.includes(code) ? locked.filter(c => c !== code) : [...locked, code] }); }}
                    >
                      {settings.lockedColors?.includes(pattern.palette[activeColor].code) ? <><Lock size={15} /> Locked</> : <><LockOpen size={15} /> Lock</>}
                    </button>
                    <button
                      type="button"
                      className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-control border bg-card px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-destructive hover:border-destructive hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-45"
                      title="Regenerate the chart without this thread (for threads you don't have or don't want)"
                      disabled={Boolean(processing) || !source || usedThreads.length <= 1}
                      onClick={() => { const code = pattern.palette[activeColor].code; changeSettings({ ...settings, lockedColors: settings.lockedColors?.filter(c => c !== code), excludedColors: [...(settings.excludedColors ?? []), code] }); }}
                    >
                      <Ban size={15} /> Exclude
                    </button>
                    {threadPicker === "bar" ? (
                      <ThreadPicker
                        className="absolute top-[calc(100%+8px)] left-0 w-full"
                        current={pattern.palette[activeColor]}
                        used={usedThreads.map(t => t.thread)}
                        onChoose={t => changeThread(t)}
                        onClose={() => setThreadPicker(null)}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            </ToolPanel>
          ) : null}
          {pattern ? <BackstitchPanel value={pattern.backstitch} onChange={b => updateMeta({ backstitch: b })} disabled={Boolean(processing)} canTrace={Boolean(source)} /> : null}
          <ToolPanel title="Listing">
            <div className="flex min-w-0 flex-col gap-3" aria-label="Listing designs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-2 text-base font-medium text-primary"><Layers size={16} />{listing.length ? `Listing · ${listing.length} designs` : "Single design"}</span>
                <Button variant="outline" size="sm" disabled={!pattern || Boolean(processing)} onClick={() => designInput.current?.click()}><Plus />Add designs</Button>
                <input ref={designInput} type="file" multiple accept={IMAGE_ACCEPT} className="sr-only" aria-label="Add design images" onChange={e => { if (e.target.files?.length) void addDesigns(e.target.files); }} />
              </div>
              {listing.length ? (
                <ol className="flex gap-2 overflow-x-auto pb-1">
                  {listing.map((item, index) => {
                    const design = item.id === activeId && pattern ? pattern : item.pattern;
                    const active = item.id === activeId;
                    return (
                      <li key={item.id} className={`flex w-48 shrink-0 flex-col gap-1 rounded-lg border bg-background p-2 ${choice(active)}`}>
                        <button type="button" className="flex min-w-0 items-center gap-2 text-left" disabled={Boolean(processing)} aria-current={active} onClick={() => void switchDesign(item.id)} title={active ? "Editing this design" : "Edit this design"}>
                          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-md bg-accent"><Image src={thumbnail(design)} alt="" width={design.width} height={design.height} className="max-h-full max-w-full [image-rendering:pixelated]" unoptimized /></span>
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate text-base font-medium">{index + 1}. {design.title || "Untitled"}</span>
                            <span className="text-base text-muted-foreground">{design.width} × {design.height}</span>
                          </span>
                        </button>
                        <span className="flex justify-end">
                          <Button variant="ghost" size="icon-sm" aria-label={`Move ${design.title} earlier`} disabled={Boolean(processing) || index === 0} onClick={() => moveDesign(item.id, -1)}><ChevronLeft /></Button>
                          <Button variant="ghost" size="icon-sm" aria-label={`Move ${design.title} later`} disabled={Boolean(processing) || index === listing.length - 1} onClick={() => moveDesign(item.id, 1)}><ChevronRight /></Button>
                          <Button variant="destructive-ghost" size="icon-sm" aria-label={`Remove ${design.title} from the listing`} disabled={Boolean(processing)} onClick={() => void removeDesign(item.id)}><Trash2 /></Button>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              ) : null}
            </div>
          </ToolPanel>
        </ToolSidebar>
      </ToolLayout>
    </div>
  );
}
