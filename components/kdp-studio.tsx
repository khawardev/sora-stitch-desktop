"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { ArrowDown, ArrowUp, BookOpen, Hash, PencilRuler } from "@/components/ui/icons";
import { ChevronLeft, ChevronRight, Download, Eye, Refresh as RefreshCw, Spinner as LoaderCircle, Trash as Trash2, Upload } from "@/components/ui/icons";
import { Studio } from "@/components/studio";
import { Button } from "@/components/ui/button";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Tabs } from "@/components/ui/segmented";
import { ToolPanel } from "@/components/ui/tool-layout";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { ThreadPicker } from "@/components/thread-picker";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { openPdf, renderPdfPage } from "@/lib/bundle";
import { convertAsync } from "@/lib/convert-async";
import { downloadBlob, downloadFolder, loadImage, readFile } from "@/lib/image";
import { getStitchStyle } from "@/lib/stitch-texture";
import { ACCENTS, applySwaps, BLEED, BOOK_ART, bookMockups, type BookArtKey, bookTitle, renderBookMockups, swapThread, coverSize, DEFAULT_ACCENT, stitchedCanvas, createCoverPdf, createInteriorPdf, MAX_MINI_STITCHES, maxPages, panelDpi, PAPERS, printedPages, spineHasText, TRIMS, usedThreads, type BookInfo, type CoverArt, type InteriorBook, type Paper, type Trim } from "@/lib/kdp";
import { displayDesignInches, EDITOR_SETTINGS, FRAME_PRESETS, type ConversionSettings, type Pattern, type Thread } from "@/lib/types";
import { COVER_DEFAULTS, coverTitle, coverTone, drawBookCover, jpegWithDpi, loadCoverFonts } from "@/lib/book-cover";
import { loadKdpProject, saveKdpProject, parseKdpProject, serializeKdpProject, type KdpCoverDesign, type KdpProject, type KdpDesign as Design, type KdpSettings as Settings, type KdpUpload } from "@/lib/kdp-project";
import { safeFilename, trimPattern } from "@/lib/pattern";
import type { ZipEntry } from "@/lib/zip";

// Amazon KDP book: upload designs → mini cross-stitch patterns (edited in the full pattern editor) → a live preview of the
// interior and cover that rebuilds on every change → interior and cover PDFs for KDP.
type Upload = KdpUpload;
const WIDTHS = [20, 25, 30, 35, 40, 45, 50, MAX_MINI_STITCHES];
const COLOURS = [4, 6, 8, 10, 12, 15, 20, 25];
const PREVIEW_DPI = 100, REBUILD_DELAY = 700, SAVE_DELAY = 500, EDITING_SAVE_DELAY = 3000;
// A leading file-order number ("14 Gift Filled Stocking", "03. Wreath") is not part of the name.
const unnumbered = (s: string) => s.replace(/^\d+[\s.)_-]*(?=\D)/, "");
// A readable default name: "blue-bird_2.png" → "Blue Bird 2"; "07-wreath.png" → "Wreath"; camera or hash names ("IMG_2041", "9346a66…") → "Pattern 3".
export function designName(file: string, n: number) {
  const base = unnumbered(file.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim());
  if (!base || /^[0-9a-f]{12,}$/i.test(base.replace(/ /g, "")) || /^(img|dsc|pxl|screenshot|image|photo)\b/i.test(base) || !/[a-z]{3}/i.test(base)) return `Pattern ${n}`;
  return base.replace(/\b\w/g, c => c.toUpperCase()).slice(0, 60);
}
const message = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";
// The whole image becomes the pattern, background included: nothing is removed or cropped.
const conversion = (s: Settings, width = s.width): ConversionSettings => ({ ...EDITOR_SETTINGS, width, colors: s.colors, removeBackground: false, crop: false });

async function makePattern(src: string, title: string, s: Settings): Promise<Pattern> {
  const pixels = await loadImage(src);
  // The stitch box: the picked frame/hoop's design area on 14 ct (as in the editor), else the longest side.
  const d = s.display && displayDesignInches(s.display.kind, s.display.width, s.display.height);
  const [bw, bh] = d ? [Math.floor(d.width * 14), Math.floor(d.height * 14)] : [s.width, s.width];
  let p = trimPattern(await convertAsync(pixels, conversion(s, bw), title));
  // Tall artwork: shrink until it fits the box's height too.
  if (p.height > bh) p = trimPattern(await convertAsync(pixels, conversion(s, Math.max(12, Math.floor(bh * p.width / p.height))), title));
  return p;
}
// The "design" cover's front at 300 DPI: the seller's art with the book's title (| splits the two lines), cover line,
// subtitle and author drawn over it. "bleed" is the cover PDF's front panel, "trim" the print-size JPG, "kindle" the
// 1600 × 2560 eBook cover (KDP's recommended size, 1:1.6).
async function designedFront(d: KdpCoverDesign, info: BookInfo, accent: string, kind: "bleed" | "trim" | "kindle") {
  await loadCoverFonts();
  const img = new Image(); img.src = d.art!.src; await img.decode();
  const fill = d.titleFill ? new Image() : undefined; if (fill) { fill.src = d.titleFill!.src; await fill.decode(); }
  const [tw, th] = TRIMS[info.trim], c = document.createElement("canvas"), bleed = kind === "bleed";
  const w = kind === "kindle" ? 1600 : tw * 300, h = kind === "kindle" ? 2560 : th * 300;
  c.width = Math.round(kind === "kindle" ? w : (tw + (bleed ? BLEED : 0)) * 300); c.height = Math.round(kind === "kindle" ? h : (th + (bleed ? BLEED * 2 : 0)) * 300);
  drawBookCover(c.getContext("2d")!, w, h, { ...coverTitle(info.title, d.line), tagline: info.subtitle, author: info.author, text: d.text, lines: d.lines, background: accent, fill, fillOpacity: d.titleFillOpacity, bigNumber: d.bigNumber !== false }, img, kind === "kindle");
  return c;
}
const HEX = /^#[\da-f]{6}$/i;
// The stitched (Aida) look of the pattern for the card, edge to edge.
const previews = new WeakMap<Pattern, { style: string; url: string }>();
export function stitchedPreview(p: Pattern) {
  const style = getStitchStyle(), cached = previews.get(p);
  if (cached?.style === style) return cached.url;
  const url = stitchedCanvas(p, false, Math.max(6, Math.ceil(480 / Math.max(p.width, p.height)))).toDataURL("image/jpeg", .9);
  previews.set(p, { style, url });
  return url;
}
// The card's stitched preview, drawn once the card nears the view and the browser is idle, so loading, adding or typing
// in a big book never waits on dozens of thumbnails.
export function StitchedThumb({ pattern }: { pattern: Pattern }) {
  const [url, setUrl] = useState(() => previews.get(pattern)?.style === getStitchStyle() ? previews.get(pattern)!.url : "");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (url || !box.current) return;
    let idle = 0;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      idle = requestIdleCallback(() => setUrl(stitchedPreview(pattern)), { timeout: 500 });
    }, { rootMargin: "600px" });
    seen.observe(box.current);
    return () => { seen.disconnect(); cancelIdleCallback(idle); };
  }, [url, pattern]);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt="" decoding="async" className="h-full w-full object-contain" /> : <div ref={box} className="size-full animate-pulse bg-muted" />;
}
// A stable number per pattern object, so memo keys can tell when a pattern really changed.
const patternIds = new WeakMap<Pattern, number>();
let nextPatternId = 0;
export const patternId = (p: Pattern) => { let id = patternIds.get(p); if (id === undefined) patternIds.set(p, id = ++nextPatternId); return id; };
// The pattern with the card's title, kept as the same object while neither changes (the PDF previews cache by object).
const titled = new WeakMap<Pattern, Pattern>();
function withTitle(p: Pattern, title: string) {
  const cached = titled.get(p);
  if (cached?.title === title) return cached;
  const next = { ...p, title }; titled.set(p, next); return next;
}

export function KdpStudio() {
  const [info, setInfo] = useState<BookInfo>({ title: "Mini | Cross Stitch Patterns", subtitle: "Quick projects for ornaments, cards and gifts", author: "", trim: "8.5x11", paper: "premium-color" });
  const [defaults, setDefaults] = useState<Settings>({ width: 40, colors: 12 });
  const [coverMode, setCoverMode] = useState<"auto" | "upload" | "design">("auto");
  const [colour, setColour] = useState("#ffffff"), [accent, setAccent] = useState<string>(DEFAULT_ACCENT), [badge, setBadge] = useState(""), [seed, setSeed] = useState(1);
  const [front, setFront] = useState<Upload>(null), [back, setBack] = useState<Upload>(null);
  const [showcase, setShowcase] = useState<Upload>(null);
  const [coverDesign, setCoverDesign] = useState<KdpCoverDesign>({ art: null, line: "", text: COVER_DEFAULTS.text, lines: COVER_DEFAULTS.lines });
  // Hex fields as typed (applied once valid), and the composed front panel for the cover PDF.
  const [hexDraft, setHexDraft] = useState<{ text?: string; lines?: string }>({});
  const [designed, setDesigned] = useState<string | null>(null);
  const [guides, setGuides] = useState(false);
  const [designs, setDesigns] = useState<Design[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [swaps, setSwaps] = useState<[string, Thread][]>([]), [picking, setPicking] = useState<string | null>(null), [cardPick, setCardPick] = useState<{ id: string; code: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  const [interior, setInterior] = useState<PDFDocumentProxy | null>(null), [cover, setCover] = useState<PDFDocumentProxy | null>(null);
  // Page count and section pages of the latest interior build (the cover's spine depends on the page count).
  const [book, setBook] = useState<Omit<InteriorBook, "doc"> | null>(null), [bookError, setBookError] = useState("");
  const [updating, setUpdating] = useState({ interior: false, cover: false });
  const [view, setView] = useState<"interior" | "cover">("interior"), [spread, setSpread] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(false);
  const [saveStatus, setSaveStatus] = useState("Loading saved book…");
  const [storageError, setStorageError] = useState("");
  const [importing, setImporting] = useState(false);
  const projectInput = useRef<HTMLInputElement>(null);
  const epoch = useRef(0);
  const interiorSeq = useRef(0), coverSeq = useRef(0);
  const writes = useRef(Promise.resolve());
  const saveRevision = useRef(0);
  const unsaved = useRef(false);
  const live = useRef(designs);
  useEffect(() => { live.current = designs; }, [designs]);
  const liveSwaps = useRef(swaps);
  useEffect(() => { liveSwaps.current = swaps; }, [swaps]);
  const queue = useRef(Promise.resolve());

  function restore(p: KdpProject) {
    epoch.current++;
    waiting.current.clear();
    setInfo(p.info); setDefaults(p.defaults); setCoverMode(p.coverMode);
    setColour(p.colour); setAccent(p.accent); setBadge(p.badge); setSeed(p.seed);
    setFront(p.front); setBack(p.back); setShowcase(p.showcase ?? null); setGuides(p.guides);
    if (p.coverDesign) setCoverDesign(p.coverDesign);
    setHexDraft({});
    liveSwaps.current = p.swaps ?? []; setSwaps(liveSwaps.current);
    const resumed = p.designs.map(d => ({ ...d, title: unnumbered(d.title) || d.title, status: d.status === "working" ? "queued" as const : d.status }));
    live.current = resumed; setDesigns(resumed); setSelected(new Set());
    setEditing(p.editing); setView(p.view); setSpread(p.spread);
    interiorSeq.current++; coverSeq.current++;
    setInterior(old => { void old?.loadingTask.destroy(); return null; });
    setCover(old => { void old?.loadingTask.destroy(); return null; });
  }
  useEffect(() => {
    let active = true;
    // Ask the browser not to evict the saved book under storage pressure (Safari otherwise clears it after 7 idle days).
    void navigator.storage?.persist?.().catch(() => {});
    loadKdpProject().then(p => { if (active) { if (p) restore(p); setAutoSaveEnabled(true); } })
      .catch(e => { if (active) { setSaveStatus("Could not load saved book"); setStorageError(message(e)); } })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);
  const project = useMemo<KdpProject>(() => ({
    format: "sorastitch-kdp", version: 1, info, defaults, coverMode, colour, accent, badge, seed,
    front, back, showcase, coverDesign, guides, designs, editing, view, spread, swaps,
  }), [info, defaults, coverMode, colour, accent, badge, seed, front, back, showcase, coverDesign, guides, designs, editing, view, spread, swaps]);
  useEffect(() => {
    if (!loaded || !autoSaveEnabled) return;
    const revision = ++saveRevision.current;
    unsaved.current = true;
    // Debounced: cloning every image into IndexedDB on each keystroke lags large books. Leaving before it lands
    // still warns (unsaved stays true until the write finishes).
    const timer = setTimeout(() => {
    writes.current = writes.current.catch(() => {}).then(() => {
      // A newer edit queued its own write; skip this stale full-project write.
      if (revision !== saveRevision.current) return;
      setSaveStatus("Saving in this browser…"); return saveKdpProject(project);
    });
    void writes.current.then(() => {
      if (revision === saveRevision.current) { unsaved.current = false; setSaveStatus("Saved in this browser"); setStorageError(""); }
    }).catch(e => { if (revision === saveRevision.current) { setSaveStatus("Book is not saved"); setStorageError(message(e)); } });
    // While the editor is open every stroke saves a draft; cloning the whole book that often lags the editor.
    }, editing ? EDITING_SAVE_DELAY : SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [loaded, autoSaveEnabled, project, editing]);
  useEffect(() => {
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (!unsaved.current) return;
      event.preventDefault(); event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, []);
  function exportProject() {
    downloadBlob(new Blob([serializeKdpProject(project)], { type: "application/json" }), `${safeFilename(bookTitle(info.title))}.kdp.json`);
  }
  async function importProject(file: File) {
    setImporting(true); setError("");
    try {
      const next = parseKdpProject(JSON.parse(await file.text()));
      // Validate the entire file before touching the current book. Keep a recovery copy before replacement.
      exportProject();
      await writes.current.catch(() => {});
      await saveKdpProject(next);
      restore(next);
      setAutoSaveEnabled(true);
    } catch (e) { setError(`Could not import book: ${message(e)}`); }
    finally { setImporting(false); }
  }

  const patch = (id: string, d: Partial<Design>) => setDesigns(list => list.map(x => x.id === id ? { ...x, ...d } : x));
  // AI reads each design's stitched preview and writes a short 2-4 word title (selected designs, or all).
  const [naming, setNaming] = useState("");
  async function nameDesigns() {
    const list = live.current.filter(d => d.pattern && (!selected.size || selected.has(d.id)));
    setError("");
    try {
      for (const [i, d] of list.entries()) {
        setNaming(`${i + 1}/${list.length}`);
        const response = await fetch("/api/pattern-name", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: stitchedPreview(d.pattern!) }) });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.name) throw new Error(`${d.title || "Design"}: ${data?.error || "naming failed. Please retry."}`);
        patch(d.id, { title: data.name });
      }
    } catch (e) { setError(message(e)); } finally { setNaming(""); }
  }
  // One conversion at a time: convertAsync cancels a conversion still running. A design already waiting in the queue
  // isn't queued twice (it reads its newest settings when its turn comes), and hand-edited designs are never overwritten.
  const waiting = useRef(new Set<string>());
  const convert = (id: string) => { if (waiting.current.has(id)) return; waiting.current.add(id); const generation = epoch.current; queue.current = queue.current.then(async () => {
    if (generation !== epoch.current) return;
    const d = live.current.find(x => x.id === id); if (!d) { waiting.current.delete(id); return; }
    if (d.edited && d.pattern) { waiting.current.delete(id); patch(id, { status: "done" }); return; }
    patch(id, { status: "working", error: undefined });
    try {
      const pattern = await makePattern(d.src, d.title, d.settings);
      if (generation !== epoch.current) return;
      const latest = live.current.find(x => x.id === id);
      if (!latest || latest.edited || latest.settings !== d.settings) return;
      patch(id, { status: "done", pattern: applySwaps(pattern, liveSwaps.current) });
    } catch (e) { if (generation === epoch.current) patch(id, { status: "error", error: message(e) }); }
    finally {
      if (generation === epoch.current) {
        waiting.current.delete(id);
        const latest = live.current.find(x => x.id === id);
        if (latest && !latest.edited && latest.settings !== d.settings) convert(id);
      }
    }
  }); };
  useEffect(() => {
    if (loaded) designs.forEach(d => { if (d.status === "queued") convert(d.id); });
    // The queue reads the latest design from live.current and deduplicates waiting jobs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, designs]);
  // Book-wide pattern settings: changing them rebuilds every design that hasn't been edited by hand.
  function changeDefaults(next: Settings) {
    setDefaults(next);
    const list = live.current.map(d => d.edited ? d : { ...d, settings: { ...next }, status: "queued" as const });
    live.current = list; setDesigns(list);
    list.forEach(d => { if (!d.edited) convert(d.id); });
  }
  function applyBookSettings(id: string) {
    if (!confirm("Rebuild this pattern from its image with the book's settings? Your manual edits to it will be replaced.")) return;
    const list = live.current.map(d => d.id === id ? { ...d, edited: false, settings: { ...defaults }, status: "queued" as const } : d);
    live.current = list; setDesigns(list); convert(id);
  }
  async function addDesigns(files: File[]) {
    setError("");
    for (const file of files) {
      try {
        const d: Design = { id: crypto.randomUUID(), src: await readFile(file), title: designName(file.name, live.current.length + 1), settings: { ...defaults }, status: "queued" };
        live.current = [...live.current, d]; setDesigns(live.current); convert(d.id);
      } catch (e) { setError(`${file.name}: ${message(e)}`); }
    }
  }
  async function pickCover(file: File, set: (u: Upload) => void) {
    try { const src = await readFile(file), img = new Image(); img.src = src; await img.decode(); set({ src, dpi: panelDpi(img.naturalWidth, img.naturalHeight, info.trim) }); }
    catch (e) { setError(message(e)); }
  }
  // Book-wide thread swap: every pattern (hand-edited too) changes now, and rebuilt or new patterns get it too.
  function swapEverywhere(from: string, to: Thread) {
    setPicking(null);
    if (from === to.code) return;
    // Earlier swaps into `from` now lead to `to`; a newer swap of `from` replaces an older one.
    const next = [...swaps.filter(([f]) => f !== from).map(([f, t]) => [f, t.code === from ? to : t] as [string, Thread]).filter(([f, t]) => f !== t.code), [from, to] as [string, Thread]];
    liveSwaps.current = next; setSwaps(next);
    const list = live.current.map(d => d.pattern ? { ...d, pattern: applySwaps(d.pattern, [[from, to]]) } : d);
    live.current = list; setDesigns(list);
  }
  // One pattern's thread swap: counts as a hand edit, so book settings won't rebuild over it.
  function swapInDesign(id: string, from: string, to: Thread) {
    setCardPick(null);
    const d = live.current.find(x => x.id === id);
    if (!d?.pattern || from === to.code) return;
    const pattern = swapThread(d.pattern, from, to);
    patch(id, { pattern, edited: true, settings: { width: Math.max(pattern.width, pattern.height), colors: d.settings.colors } });
  }
  // One state update for any number of designs, so the book previews rebuild once, not per design.
  const removeDesigns = (ids: Set<string>) => {
    const list = live.current.filter(d => !ids.has(d.id));
    live.current = list; setDesigns(list);
    setSelected(new Set()); setEditing(e => e && ids.has(e) ? null : e);
  };
  const toggleSelected = (id: string, on: boolean) => setSelected(s => { const next = new Set(s); if (on) next.add(id); else next.delete(id); return next; });
  const move = (i: number, by: number) => setDesigns(list => { const next = [...list], j = i + by; if (j < 0 || j >= next.length) return list; [next[i], next[j]] = [next[j], next[i]]; return next; });

  // Keyed on the patterns and titles only: editor drafts also live in `designs`, and a new `ready` array would rebuild
  // the whole interior and cover PDFs (and mockups) on every brush stroke.
  const readyKey = designs.map(d => d.pattern ? `${patternId(d.pattern)}\u0000${d.title}` : "").join("\u0001");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ready = useMemo(() => designs.filter(d => d.pattern).map(d => withTitle(d.pattern!, d.title || "Untitled")), [readyKey]);
  // Every DMC thread stitched anywhere in the book, most stitches first.
  const bookThreads = useMemo(() => {
    const all = new Map<string, { thread: Thread; stitches: number; patterns: number }>();
    for (const d of designs) {
      if (!d.pattern) continue;
      const counts = new Map<number, number>();
      for (const c of d.pattern.cells) if (c >= 0) counts.set(c, (counts.get(c) ?? 0) + 1);
      for (const [i, n] of counts) {
        const thread = d.pattern.palette[i], entry = all.get(thread.code) ?? { thread, stitches: 0, patterns: 0 };
        entry.stitches += n; entry.patterns++; all.set(thread.code, entry);
      }
    }
    return [...all.values()].sort((a, b) => b.stitches - a.stitches);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyKey]);
  // Download links of the ready designs, in book order (a changed link alone doesn't rebuild the patterns).
  const linkKey = designs.filter(d => d.pattern).map(d => d.link?.trim() ?? "").join("\n");
  const downloads = useMemo(() => linkKey.split("\n"), [linkKey]);
  const pending = designs.some(d => d.status === "queued" || d.status === "working");
  const printed = book ? printedPages(book.total) : 0, size = book ? coverSize(info.trim, printed, info.paper) : null;
  const coverReady = coverMode === "auto" || (coverMode === "upload" ? !!front && !!back : !!coverDesign.art && !!designed);
  const art = (): CoverArt => ({ colour, accent, badge, seed, ...(coverMode === "upload" ? { mode: "upload" as const, front: front!.src, back: back!.src }
    : coverMode === "design" ? { mode: "upload" as const, front: designed!, back: back?.src ?? "" } : { mode: "auto" as const }) });
  // The designed front follows the book's text and the cover settings a moment after they stop changing.
  useEffect(() => {
    if (coverMode !== "design" || !coverDesign.art) return;
    let active = true;
    const timer = setTimeout(() => void designedFront(coverDesign, info, accent, "bleed")
      .then(c => { if (active) setDesigned(c.toDataURL("image/jpeg", .95)); c.width = c.height = 1; }, e => { if (active) setError(message(e)); }), REBUILD_DELAY);
    return () => { active = false; clearTimeout(timer); };
  }, [coverMode, coverDesign, info, accent]);
  async function downloadFront(kind: "trim" | "kindle") {
    setError(""); setBusy(kind === "kindle" ? "Preparing Kindle cover…" : "Preparing front cover…");
    try { const c = await designedFront(coverDesign, info, accent, kind); downloadBlob(await jpegWithDpi(c, 300), `${safeFilename(bookTitle(info.title))}-${kind === "kindle" ? "kindle-ebook" : "front"}-cover.jpg`); c.width = c.height = 1; }
    catch (e) { setError(message(e)); } finally { setBusy(""); }
  }

  // Hand-held mockups for the spec pages render in the background (cached per chart); the interior rebuilds with them
  // once new ones are ready. Until then each spec page shows the stitched preview alone.
  const [mockTick, setMockTick] = useState(0);
  // Optional book artwork (transparent PNGs in public/kdp-art), each replacing a drawn illustration when present.
  const [pics, setPics] = useState<Partial<Record<BookArtKey, string>>>({});
  useEffect(() => {
    let on = true;
    void Promise.all(BOOK_ART.map(async key => {
      const res = await fetch(`/kdp-art/${key}.png`).catch(() => null);
      if (!res?.ok || res.headers.get("content-type") !== "image/png") return null;
      return [key, await readFile(new File([await res.blob()], `${key}.png`, { type: "image/png" }))] as const;
    })).then(list => { if (on) setPics(Object.fromEntries(list.filter(e => e !== null))); }).catch(() => {});
    return () => { on = false; };
  }, []);
  useEffect(() => {
    if (!ready.length) return;
    let stale = false;
    const timer = setTimeout(() => void renderBookMockups(ready, () => stale).then(any => { if (any && !stale) setMockTick(t => t + 1); }), REBUILD_DELAY);
    return () => { stale = true; clearTimeout(timer); };
  }, [ready]);
  // mockTick: the cache filled, so read it again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const mockups = useMemo(() => ready.map(bookMockups), [ready, mockTick]);

  // Live previews: each rebuilds a moment after its inputs stop changing. Older builds that finish late are dropped.
  const canBuild = ready.length > 0;
  useEffect(() => {
    if (!canBuild) return;
    const seq = ++interiorSeq.current;
    const timer = setTimeout(async () => {
      setUpdating(u => ({ ...u, interior: true }));
      try {
        const { doc, ...built } = createInteriorPdf(ready, info, accent, downloads, mockups, pics);
        const pdf = await openPdf(doc.output("arraybuffer"), 200 * 1024 * 1024);
        if (seq !== interiorSeq.current) { void pdf.loadingTask.destroy(); return; }
        setInterior(old => { void old?.loadingTask.destroy(); return pdf; });
        setBook(built); setBookError("");
      } catch (e) { if (seq === interiorSeq.current) { setBook(null); setBookError(message(e)); } }
      finally { if (seq === interiorSeq.current) setUpdating(u => ({ ...u, interior: false })); }
    }, REBUILD_DELAY);
    return () => clearTimeout(timer);
  }, [canBuild, ready, info, accent, downloads, mockups, pics]);
  useEffect(() => {
    if (!canBuild || !coverReady || !book) return;
    const seq = ++coverSeq.current, cover = art(), pages = book.total;
    const timer = setTimeout(async () => {
      setUpdating(u => ({ ...u, cover: true }));
      try {
        const bytes = (await createCoverPdf(ready, info, cover, pages, { guides, dpi: PREVIEW_DPI })).output("arraybuffer");
        const pdf = await openPdf(bytes, 200 * 1024 * 1024);
        if (seq !== coverSeq.current) { void pdf.loadingTask.destroy(); return; }
        setCover(old => { void old?.loadingTask.destroy(); return pdf; });
      } catch (e) { if (seq === coverSeq.current) setError(message(e)); }
      finally { if (seq === coverSeq.current) setUpdating(u => ({ ...u, cover: false })); }
    }, REBUILD_DELAY);
    return () => clearTimeout(timer);
    // art() reads exactly these values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canBuild, coverReady, book?.total, ready, info, coverMode, colour, accent, badge, seed, front, back, designed, guides]);

  // Final files: rebuilt at full quality (300 DPI cover, never with guides).
  async function download(kind: "interior" | "cover") {
    setError(""); setBusy(kind === "interior" ? "Preparing interior…" : "Preparing 300 DPI cover…");
    try {
      await new Promise(r => setTimeout(r, 30));
      // Built fresh so the cover's spine always matches the interior's final page count.
      if (kind === "interior") await renderBookMockups(ready);
      const built = createInteriorPdf(ready, info, accent, downloads, ready.map(bookMockups), pics);
      const bytes = kind === "interior" ? built.doc.output("arraybuffer") : (await createCoverPdf(ready, info, art(), built.total)).output("arraybuffer");
      downloadBlob(new Blob([bytes], { type: "application/pdf" }), `${safeFilename(bookTitle(info.title))}-${kind}.pdf`);
    } catch (e) { setError(message(e)); } finally { setBusy(""); }
  }

  // Amazon A+ images (cover, inside this book, page spreads, size levels, QR downloads, collection grid). The cover is
  // the seller's A+ cover when uploaded, else the front of a fresh guide-free print cover; pages come from the current
  // interior preview.
  async function downloadAplus() {
    if (!interior || !book) return;
    setError(""); setBusy("Preparing A+ images…");
    try {
      const aplus = await import("@/lib/kdp-aplus");
      const load = async (url: string) => { const img = new Image(); img.src = url; await img.decode(); return img; };
      let front: HTMLImageElement | HTMLCanvasElement;
      if (showcase) front = await load(showcase.src);
      // Designed cover: the Kindle eBook front (bold, thumbnail-ready) stands in for the book.
      else if (coverMode === "design" && coverDesign.art) front = await designedFront(coverDesign, info, accent, "kindle");
      else {
        const coverPdf = await openPdf((await createCoverPdf(ready, info, art(), book.total, { dpi: PREVIEW_DPI })).output("arraybuffer"), 200 * 1024 * 1024);
        const whole = await load(await renderPdfPage(coverPdf, 1, 3000)); void coverPdf.loadingTask.destroy();
        const sz = coverSize(info.trim, book.total, info.paper), k = whole.width / sz.width;
        front = document.createElement("canvas"); front.width = Math.round(sz.trimWidth * k); front.height = Math.round(sz.trimHeight * k);
        front.getContext("2d")!.drawImage(whole, (sz.width - BLEED - sz.trimWidth) * k, BLEED * k, front.width, front.height, 0, 0, front.width, front.height);
      }
      // Each design's chart page, and its specifications page right after it.
      const pages = await Promise.all(book.patternPages.slice(0, 3).map(async p => ({ chart: await load(await renderPdfPage(interior, p, 1600)), spec: await load(await renderPdfPage(interior, p + 1, 1600)) })));
      // The seller's own cover art sets the A+ colour (its background); the generated cover keeps the accent.
      const tone = showcase || coverMode !== "auto" ? coverTone(front) : accent;
      const images = await aplus.aplusImages({ patterns: ready, cover: front, accent: tone, pages, hasLinks: downloads.some(l => /^https?:\/\/\S+$/i.test(l.trim())) });
      const base = safeFilename(bookTitle(info.title)), files: ZipEntry[] = [];
      for (const [i, [name, c]] of images.entries()) {
        const blob = await new Promise<Blob | null>(r => c.toBlob(r, "image/png"));
        if (blob) files.push({ name: `${base}-aplus-${i + 1}-${name}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
      }
      await downloadFolder(files, `${base}-amazon-aplus`);
    } catch (e) { setError(message(e)); } finally { setBusy(""); }
  }

  // Spreads like a printed book: page 1 alone on the right, then 2–3, 4–5…
  const pages = interior?.numPages ?? 0, spreads = Math.floor(pages / 2) + 1, at = Math.min(spread, Math.max(0, spreads - 1));
  const spreadPages = at === 0 ? [1] : [at * 2, at * 2 + 1].filter(n => n <= pages);
  const jump = (page: number) => { setView("interior"); setSpread(Math.floor(page / 2)); };
  const sections = book ? [...book.sections, ...ready.map((p, i) => [p.title, book.patternPages[i]] as [string, number])].filter(([, p]) => p).sort((a, b) => a[1] - b[1]) : [];
  const current = designs.find(d => d.id === editing);

  if (!loaded) return <div className="flex min-h-full flex-col"><main className="mx-auto w-full max-w-[1080px] p-4 pb-10 min-[1000px]:p-8"><p role="status">Loading saved book…</p></main></div>;
  return <div className="flex min-h-full flex-col">
    <main className="mx-auto w-full max-w-[1080px] p-4 pb-10 min-[1000px]:p-8 kdp-workspace" inert={importing} hidden={!!current?.pattern}>
      <div className="mb-4 flex flex-col items-start gap-5 md:flex-row md:items-center md:justify-between [&_h1]:text-lg [&_h1]:font-semibold [&_h1]:tracking-tight [&_p]:mt-1.5 [&_p]:text-muted-foreground"><div><h1>Amazon KDP book</h1><p>Upload designs and fine-tune them in the pattern editor. The book and cover preview update as you go; download PDF files for KDP.</p></div></div>
      {storageError && <div className="mb-5 rounded-control border border-destructive bg-muted px-4.5 py-3.5 text-sm text-destructive" role="alert">{storageError} Export a complete backup before leaving this page.</div>}
      {error && <div className="mb-5 rounded-control border border-destructive bg-muted px-4.5 py-3.5 text-sm text-destructive" role="alert">{error}</div>}
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 [&_.grid]:grid-cols-[minmax(0,1fr)]">
          <ToolPanel title="Book">
            <label className="grid gap-1 text-base">Title<Input value={info.title} maxLength={90} onChange={e => setInfo({ ...info, title: e.target.value })} /><span className="text-base text-muted-foreground">Text after | is the coloured line on the cover and title page.</span></label>
            <label className="grid gap-1 text-base">Subtitle<Input value={info.subtitle} maxLength={120} onChange={e => setInfo({ ...info, subtitle: e.target.value })} /></label>
            <label className="grid gap-1 text-base">Author<Input value={info.author} maxLength={60} onChange={e => setInfo({ ...info, author: e.target.value })} /></label>
            <label className="grid gap-1 text-base">ISBN (optional)<Input value={info.isbn ?? ""} maxLength={20} placeholder="978-…" onChange={e => setInfo({ ...info, isbn: e.target.value })} /><span className="text-base text-muted-foreground">Leave empty to use KDP&apos;s free ISBN; KDP shows it on the product page.</span></label>
            <label className="grid gap-1 text-base">Copyright page links (optional)<Textarea rows={3} maxLength={600} placeholder={"Instagram: @yourshop\nFacebook: Your Shop\nhttps://yourshop.etsy.com"} value={info.links ?? ""} onChange={e => setInfo({ ...info, links: e.target.value })} /><span className="text-base text-muted-foreground">One per line. Facebook, Instagram, TikTok, YouTube, Pinterest and Etsy lines get an icon.</span></label>
            <label className="grid gap-1 text-base">Trim size<Select value={info.trim} onChange={e => setInfo({ ...info, trim: e.target.value as Trim })}>{Object.keys(TRIMS).map(t => <option key={t} value={t}>{`${t.replace("x", "\" × ")}"${t === "8.27x11.69" ? " (A4)" : t === "8.25x11" ? " (custom)" : ""}`}</option>)}</Select></label>
            <label className="grid gap-1 text-base">Interior & paper<Select value={info.paper} onChange={e => setInfo({ ...info, paper: e.target.value as Paper })}>{Object.entries(PAPERS).map(([k, p]) => <option key={k} value={k} disabled={!maxPages(info.trim, k as Paper)}>{p.label} ({p.min}–{maxPages(info.trim, k as Paper) || "n/a"} pages)</option>)}</Select>{info.paper.startsWith("bw") && <span className="text-base text-amber-700">Black ink prints the charts in greys; the symbols keep them readable.</span>}</label>
            <div className="grid gap-1.5 text-base">
              <span>Accent colour</span>
              <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Accent colour">
                {ACCENTS.map(([name, hex]) => <button key={hex} type="button" role="radio" aria-checked={accent === hex} aria-label={name} title={name} onClick={() => setAccent(hex)}
                  className={`size-8 rounded-full border-2 ${accent === hex ? "border-foreground" : "border-transparent"} ring-1 ring-black/10`} style={{ backgroundColor: hex }} />)}
                <label className="relative size-8 cursor-pointer overflow-hidden rounded-full ring-1 ring-black/10" title="Custom colour" style={{ background: ACCENTS.some(([, h]) => h === accent) ? "conic-gradient(red,yellow,lime,cyan,blue,magenta,red)" : accent }}>
                  <input type="color" aria-label="Custom accent colour" value={accent} onChange={e => setAccent(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
                </label>
              </div>
            </div>
            <span className="text-base text-muted-foreground">Used for the cover title line, badge and spine, and the second title line, stitch diagrams and borders inside.</span>
          </ToolPanel>
          <ToolPanel title="Cover">
            <Select value={coverMode} onChange={e => setCoverMode(e.target.value as "auto" | "upload" | "design")}><option value="auto">Create from my patterns</option><option value="design">Add the book&apos;s text to my cover art</option><option value="upload">Use my front & back images</option></Select>
            {coverMode === "auto" && <>
              <label className="grid gap-1 text-base">Cover label (optional)<Input value={badge} maxLength={10} placeholder="Vol. 1" onChange={e => setBadge(e.target.value)} /><span className="text-base text-muted-foreground">Shown in the black bar, before the pattern count.</span></label>
              <Button variant="outline" size="sm" onClick={() => setSeed(s => s + 1)}><RefreshCw />Shuffle cover designs</Button>
            </>}
            {coverMode === "upload" && <>
              <ImageDropzone id="kdp-front" image={front?.src} label="Front cover" replaceLabel="Replace front" onFile={f => void pickCover(f, setFront)} />
              {front && front.dpi < 300 && <p className="text-base text-amber-700">Front is {front.dpi} DPI. KDP asks for 300 DPI ({Math.round((TRIMS[info.trim][0] + .125) * 300)} × {Math.round((TRIMS[info.trim][1] + .25) * 300)} px).</p>}
              <ImageDropzone id="kdp-back" image={back?.src} label="Back cover" replaceLabel="Replace back" onFile={f => void pickCover(f, setBack)} />
              {back && back.dpi < 300 && <p className="text-base text-amber-700">Back is {back.dpi} DPI. KDP asks for 300 DPI.</p>}
              <p className="text-base text-muted-foreground">Images fill each panel including bleed. Keep text 0.25&quot; from the edges and leave the back&apos;s bottom-right 2&quot; × 1.2&quot; free for the barcode. The spine uses the accent colour.</p>
            </>}
            {coverMode === "design" && <>
              <ImageDropzone id="kdp-cover-art" image={coverDesign.art?.src} label="Front cover art (no text)" replaceLabel="Replace cover art" onFile={f => void pickCover(f, art => setCoverDesign(d => ({ ...d, art })))} />
              <p className="text-base text-muted-foreground">Leave the lower half calm: the title (before “:”, split over two lines; | picks the split), subtitle and author from Book are added there with the border and separator.</p>
              {coverDesign.art && coverDesign.art.dpi < 300 && <p className="text-base text-amber-700">Art is {coverDesign.art.dpi} DPI. For a sharp print use {Math.round((TRIMS[info.trim][0] + .125) * 300)} × {Math.round((TRIMS[info.trim][1] + .25) * 300)} px.</p>}
              <label className="grid gap-1 text-base">Cover line (optional)<Input value={coverDesign.line} maxLength={100} placeholder="60 Mini Winter Festive Patterns" onChange={e => setCoverDesign(d => ({ ...d, line: e.target.value }))} /><span className="text-base text-muted-foreground">Bold line under the title. Empty: the part of the title after “:”.</span></label>
              {([["text", "Title & text"], ["lines", "Border & separator"]] as const).map(([k, label]) => <div key={k} className="flex items-center gap-2 text-base">
                <input type="color" aria-label={label} value={coverDesign[k]} onChange={e => { setHexDraft(h => ({ ...h, [k]: undefined })); setCoverDesign(d => ({ ...d, [k]: e.target.value })); }} className="size-9 shrink-0 cursor-pointer rounded-md border-0 bg-transparent p-0" />
                <Input aria-label={`${label} hex`} className="w-28 font-mono" maxLength={7} value={hexDraft[k] ?? coverDesign[k]} onChange={e => { const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`; setHexDraft(h => ({ ...h, [k]: v })); if (HEX.test(v)) setCoverDesign(d => ({ ...d, [k]: v })); }} />
                <span>{label}</span>
              </div>)}
              <label className="flex items-center gap-2 text-base"><input type="checkbox" checked={coverDesign.bigNumber !== false} onChange={e => setCoverDesign(d => ({ ...d, bigNumber: e.target.checked }))} />Big number beside the lines</label>
              <p className="text-base text-muted-foreground">When the cover line starts with a number (“50 Projects…”), it&apos;s shown large, spanning the second title line and the rest of the cover line.</p>
              <ImageDropzone id="kdp-title-fill" image={coverDesign.titleFill?.src} label="Title word image (optional)" replaceLabel="Replace title image" onFile={f => void pickCover(f, titleFill => setCoverDesign(d => ({ ...d, titleFill })))} />
              {coverDesign.titleFill ? <>
                <label className="grid gap-1 text-base">Title image strength {Math.round((coverDesign.titleFillOpacity ?? 1) * 100)}%<input type="range" min={10} max={100} step={5} value={Math.round((coverDesign.titleFillOpacity ?? 1) * 100)} onChange={e => setCoverDesign(d => ({ ...d, titleFillOpacity: +e.target.value / 100 }))} /></label>
                <Button variant="ghost" size="sm" onClick={() => setCoverDesign(d => ({ ...d, titleFill: null }))}>Remove title image</Button>
              </> : <p className="text-base text-muted-foreground">A picture (e.g. a flag) shown inside the big first title word. Lower strength lets the text colour show through.</p>}
              <ImageDropzone id="kdp-design-back" image={back?.src} label="Back cover (optional)" replaceLabel="Replace back" onFile={f => void pickCover(f, setBack)} />
              {back ? <Button variant="ghost" size="sm" onClick={() => setBack(null)}>Remove back image</Button> : <p className="text-base text-muted-foreground">Without one the back is the accent colour. Keep its bottom-right 2&quot; × 1.2&quot; free for the barcode.</p>}
              <Button variant="outline" size="sm" disabled={!coverDesign.art || !!busy} onClick={() => void downloadFront("trim")}><Download />Print front cover JPG (300 DPI)</Button>
              <Button variant="outline" size="sm" disabled={!coverDesign.art || !!busy} onClick={() => void downloadFront("kindle")}><Download />Kindle eBook cover JPG (1600 × 2560)</Button>
              <p className="text-base text-muted-foreground">The Kindle cover is made for small thumbnails: bold title and author, no subtitle line (enter it in KDP&apos;s Subtitle field). Your art fills the top and fades into its own colour below.</p>
            </>}
            <label className="flex items-center gap-2 text-base"><input type="checkbox" checked={guides} onChange={e => setGuides(e.target.checked)} />Show KDP template guides in the preview</label>
            <ImageDropzone id="kdp-showcase" image={showcase?.src} label="Cover for A+ images (optional)" replaceLabel="Replace A+ cover" onFile={f => void pickCover(f, setShowcase)} />
            {showcase ? <Button variant="ghost" size="sm" onClick={() => setShowcase(null)}>Use the book cover instead</Button>
              : <p className="text-base text-muted-foreground">Your own front cover design for the Amazon A+ images. Without one, they show this book&apos;s cover.</p>}
          </ToolPanel>
          <ToolPanel title="Pattern settings">
            <span className="text-base text-muted-foreground">Changes rebuild every pattern straight away, except ones you edited by hand.</span>
            <label className="grid gap-1 text-base">Frame or hoop<Select value={defaults.display ? FRAME_PRESETS.findIndex(f => f.kind === defaults.display!.kind && f.width === defaults.display!.width && f.height === defaults.display!.height) : -1} onChange={e => { const f = FRAME_PRESETS[Number(e.target.value)]; changeDefaults({ ...defaults, display: f && { kind: f.kind, width: f.width, height: f.height } }); }}>
              <option value={-1}>None (use longest side)</option>
              {FRAME_PRESETS.map((f, k) => <option key={k} value={k}>{f.kind === "hoop" ? `${f.width}" hoop` : `${f.label} ${f.kind === "qsnap" ? "Q-Snap" : "frame"}`}</option>)}
            </Select></label>
            <label className="grid gap-1 text-base">Longest side<Select disabled={Boolean(defaults.display)} value={defaults.width} onChange={e => changeDefaults({ ...defaults, width: Number(e.target.value) })}>{WIDTHS.map(w => <option key={w} value={w}>{w} stitches ({(w / 14).toFixed(1)}&quot; on 14 ct)</option>)}</Select></label>
            <label className="grid gap-1 text-base">Colours<Select value={defaults.colors} onChange={e => changeDefaults({ ...defaults, colors: Number(e.target.value) })}>{COLOURS.map(c => <option key={c} value={c}>{c} DMC colours</option>)}</Select></label>
          </ToolPanel>
          {!!bookThreads.length && <ToolPanel title={`DMC colours in this book (${bookThreads.length})`} className="relative">
            <span className="text-base text-muted-foreground">Click a colour to change it in every pattern at once. Picking a colour already used merges them.</span>
            <ul className="grid gap-0.5">
              {bookThreads.map(({ thread, stitches, patterns }) => <li key={thread.code}>
                <button type="button" onClick={() => setPicking(picking === thread.code ? null : thread.code)} aria-expanded={picking === thread.code} title={`DMC ${thread.code} ${thread.name}`}
                  className="flex w-full items-center gap-2 rounded-sm px-1.5 py-1.5 text-left text-base hover:bg-muted aria-expanded:bg-muted">
                  <span className="size-5 shrink-0 rounded-sm ring-1 ring-black/15" style={{ backgroundColor: thread.hex }} />
                  <strong className="w-12 font-medium">{thread.code}</strong>
                  <span className="min-w-0 flex-1 truncate">{thread.name}</span>
                  <span className="shrink-0 text-muted-foreground">{patterns}/{ready.length} · {stitches}</span>
                </button>
              </li>)}
            </ul>
            {picking && bookThreads.some(t => t.thread.code === picking) && <ThreadPicker className="absolute top-16 left-0 w-full" current={bookThreads.find(t => t.thread.code === picking)!.thread} used={bookThreads.map(t => t.thread)}
              onChoose={t => swapEverywhere(picking, t)} onClose={() => setPicking(null)} help="Changes this colour in every pattern in the book, including hand-edited ones and patterns you add later." />}
          </ToolPanel>}
          <ToolPanel title="Download for KDP">
            {book && size && <p className="text-base text-muted-foreground">{ready.length} patterns · {printed} printed pages{printed > book.total ? " (KDP adds the last blank page)" : ""} · spine {size.spine.toFixed(3)}&quot; · cover {size.width.toFixed(3)}&quot; × {size.height.toFixed(3)}&quot;{spineHasText(printed, info.paper) ? "" : " · spine too thin for text (blank spine)"}</p>}
            {book && <p className="text-base text-muted-foreground">In KDP Print Setup choose: <b>{info.trim.replace("x", "\" × ")}&quot;</b> trim · <b>{PAPERS[info.paper].label}</b> · <b>No bleed</b>. KDP will show {printed} pages.</p>}
            {bookError && <p className="text-base text-destructive">{bookError}</p>}
            <Button disabled={!canBuild || !book || pending || !!busy} onClick={() => void download("interior")}>{busy.includes("interior") ? <LoaderCircle className="animate-spin" /> : <Download />}Interior PDF</Button>
            <Button disabled={!canBuild || !book || pending || !!busy || !coverReady} onClick={() => void download("cover")}>{busy.includes("cover") ? <LoaderCircle className="animate-spin" /> : <Download />}Cover PDF (300 DPI)</Button>
            <Button variant="outline" disabled={!canBuild || !book || !interior || pending || !!busy || !coverReady} onClick={() => void downloadAplus()} title="Amazon A+ images (1940×1200): cover, inside this book, page spreads, size levels, QR downloads and the design collection">{busy.includes("A+") ? <LoaderCircle className="animate-spin" /> : <Download />}Amazon A+ images</Button>
            <p className="text-base text-muted-foreground">{busy || (pending ? "Waiting for designs to finish converting…" : "Upload the interior as the manuscript (no bleed) and the cover as “Upload a cover you already have”. Downloads never include guides.")}</p>
          </ToolPanel>
      <ToolPanel title="Backup" aria-label="Save and restore book">
        <div className="min-w-48 flex-1"><p className="text-base" role="status">{saveStatus}</p><p className="text-base text-muted-foreground">Complete backups include original images, edited patterns, all book settings and your place in the preview.</p></div>
        <Button variant="outline" disabled={importing} onClick={exportProject}><Download />Export complete backup</Button>
        <Button variant="outline" disabled={importing || pending} onClick={() => projectInput.current?.click()}><Upload />{importing ? "Importing…" : "Import complete backup"}</Button>
        <input ref={projectInput} type="file" accept=".json,.kdp.json,application/json" className="hidden" aria-label="Import KDP backup" onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void importProject(file); }} />
        <p className="w-full text-base text-muted-foreground">Import replaces this book. A backup of your current book downloads first. Browser saves stay on this device; keep an exported backup for safekeeping or moving to another browser.</p>
      </ToolPanel>
        </aside>

        <div className="grid min-w-0 content-start gap-3">
        <ToolPanel title="Book preview" aria-label="Book preview">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tabs id="kdp-view" panels={false} value={view} onValueChange={setView} items={[{ value: "interior", label: "Interior pages" }, { value: "cover", label: "Cover" }]} />
            <span className="flex items-center gap-1.5 text-base text-muted-foreground" role="status">{updating[view] ? <><LoaderCircle className="size-4 animate-spin" />Updating…</> : view === "interior" ? interior ? "Up to date" : "" : cover ? "Up to date" : ""}</span>
            {view === "interior" && interior && <div className="flex items-center gap-1">
              <Button size="icon-sm" variant="ghost" aria-label="Previous pages" disabled={at === 0} onClick={() => setSpread(at - 1)}><ChevronLeft /></Button>
              <Select aria-label="Go to section" className="w-56 text-base" value={String(sections.find(([, p]) => Math.floor(p / 2) === at)?.[1] ?? "")} onChange={e => jump(Number(e.target.value))}>
                {!sections.some(([, p]) => Math.floor(p / 2) === at) && <option value="">{`Pages ${spreadPages.join("–")}`}</option>}
                {sections.map(([label, p]) => <option key={`${label}-${p}`} value={String(p)}>{`p. ${p} · ${label}`}</option>)}
              </Select>
              <Button size="icon-sm" variant="ghost" aria-label="Next pages" disabled={at >= spreads - 1} onClick={() => setSpread(at + 1)}><ChevronRight /></Button>
            </div>}
          </div>
          <div className="rounded-control bg-tray p-4">
            {!canBuild || bookError ? <div className="grid place-items-center gap-2 py-24 text-center text-muted-foreground"><BookOpen /><p>{bookError || "Add designs to see your book here."}</p></div>
              : view === "interior" ? interior ? <div className="mx-auto grid grid-cols-2">
                {at === 0 && <div />}
                {spreadPages.map(n => <PdfPage key={n % 2} pdf={interior} page={n} />)}
                <p className="col-span-full pt-2 text-center text-base text-muted-foreground">{spreadPages.map(n => `Page ${n}`).join(" · ")} of {pages}</p>
              </div> : <div className="grid place-items-center py-24"><LoaderCircle className="animate-spin text-muted-foreground" /></div>
              : !coverReady ? <p className="py-24 text-center text-muted-foreground">Upload the front and back images to preview the cover.</p>
                : cover ? <><PdfPage pdf={cover} page={1} /><p className="pt-2 text-center text-base text-muted-foreground">Back · spine · front, with 0.125&quot; bleed. Preview at {PREVIEW_DPI} DPI; the download is 300 DPI.</p></> : <div className="grid place-items-center py-24"><LoaderCircle className="animate-spin text-muted-foreground" /></div>}
          </div>
        </ToolPanel>
        <ToolPanel title="Designs" meta={designs.length ? `${designs.length} patterns` : null}>
          <ImageDropzone id="kdp-designs" label="Add designs" replaceLabel="Add designs" onFiles={files => void addDesigns(files)} hint="One image per pattern · PNG, JPG, WebP or AVIF" />
          {!!designs.length && <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-base">
              <Checkbox checked={selected.size === designs.length ? true : selected.size ? "indeterminate" : false}
                onCheckedChange={on => setSelected(on === true ? new Set(designs.map(d => d.id)) : new Set())} />
              Select all
            </label>
            <Button size="sm" variant="ghost" disabled={!!naming} onClick={() => void nameDesigns()}
              title="AI reads each design and writes a short 2-4 word title for the book pages">
              {naming ? <><LoaderCircle className="animate-spin" />Naming {naming}</> : <><PencilRuler />{selected.size ? "Name selected" : "Name all"}</>}
            </Button>
            <Button size="sm" variant="ghost" disabled={!!naming || !designs.some(d => unnumbered(d.title) !== d.title)}
              onClick={() => setDesigns(list => list.map(d => (!selected.size || selected.has(d.id)) && unnumbered(d.title) ? { ...d, title: unnumbered(d.title) } : d))}
              title={'Remove the leading number from each name: "14 Gift Filled Stocking" becomes "Gift Filled Stocking"'}>
              <Hash />Remove numbers
            </Button>
            {!!selected.size && <>
              <span className="text-base text-muted-foreground">{selected.size} selected</span>
              <Button size="sm" variant="destructive-ghost" className="ml-auto"
                onClick={() => { if (confirm(`Delete ${selected.size} pattern${selected.size === 1 ? "" : "s"}? This can't be undone.`)) removeDesigns(selected); }}>
                <Trash2 />Delete selected
              </Button>
            </>}
          </div>}
          {!!designs.length && <ul className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
            {designs.map((d, i) => <li key={d.id} className="[contain-intrinsic-size:auto_440px] [content-visibility:auto] grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2.5 rounded-control border p-3">
              <div className="grid min-w-0 grid-cols-2 gap-2">
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-muted" title="Your image">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={d.src} alt="" loading="lazy" decoding="async" className="max-h-full max-w-full object-contain" />
                </div>
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-muted" title="Cross stitch preview">
                  {d.pattern ? <StitchedThumb key={patternId(d.pattern)} pattern={d.pattern} />
                    : d.status === "error" ? <p className="p-2 text-center text-base text-destructive">{d.error}</p> : <LoaderCircle className="animate-spin text-muted-foreground" />}
                </div>
              </div>
              <Input aria-label="Pattern name" value={d.title} maxLength={60} onChange={e => patch(d.id, { title: e.target.value })} />
              <Input aria-label="Download link" type="url" value={d.link ?? ""} maxLength={500} placeholder="Download link for the QR page (optional)" onChange={e => patch(d.id, { link: e.target.value })} />
              {!!d.link?.trim() && !/^https?:\/\/\S+$/i.test(d.link.trim()) && <p className="text-base text-amber-700">Use a full web address starting with https:// to get a QR code.</p>}
              {d.pattern && <p className="text-base text-muted-foreground">{d.pattern.width} × {d.pattern.height} stitches · {usedThreads(d.pattern).length} colours · {(Math.max(d.pattern.width, d.pattern.height) / 14).toFixed(1)}&quot; on 14 ct</p>}
              {d.pattern && <div className="flex flex-wrap gap-1" aria-label="Colours in this pattern">
                {usedThreads(d.pattern).map(c => d.pattern!.palette[c]).map(t => <button key={t.code} type="button" title={`DMC ${t.code} ${t.name} · click to change in this pattern`} aria-label={`Change DMC ${t.code} ${t.name}`}
                  aria-expanded={cardPick?.id === d.id && cardPick.code === t.code} onClick={() => setCardPick(cardPick?.id === d.id && cardPick.code === t.code ? null : { id: d.id, code: t.code })}
                  className="size-7 rounded-sm ring-1 ring-black/15 transition-transform hover:scale-110 aria-expanded:ring-2 aria-expanded:ring-foreground" style={{ backgroundColor: t.hex }} />)}
              </div>}
              {cardPick?.id === d.id && d.pattern?.palette.some(t => t.code === cardPick.code) && <ThreadPicker className="w-full" current={d.pattern.palette.find(t => t.code === cardPick.code)!} used={usedThreads(d.pattern).map(c => d.pattern!.palette[c])}
                onChoose={t => swapInDesign(d.id, cardPick.code, t)} onClose={() => setCardPick(null)} help="Changes this colour in this pattern only. Use “DMC colours in this book” to change it everywhere." />}
              {d.edited && (d.settings.width !== defaults.width || d.settings.colors !== defaults.colors) && <p className="flex flex-wrap items-center gap-x-2 text-base text-muted-foreground">Edited by hand, so book settings don&apos;t change it.<button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => applyBookSettings(d.id)}>Use book settings</button></p>}
              {d.pattern && Math.max(d.pattern.width, d.pattern.height) > MAX_MINI_STITCHES && <p className="text-base text-amber-700">Over 4&quot; on 14 ct, larger than the book promises.</p>}
              <div className="flex min-w-0 items-center gap-1">
                <Checkbox className="mr-1" aria-label={`Select ${d.title || "pattern"}`} checked={selected.has(d.id)} onCheckedChange={on => toggleSelected(d.id, on === true)} />
                <Button size="sm" variant="outline" className="min-w-0 flex-1" disabled={!d.pattern} onClick={() => setEditing(d.id)}><PencilRuler />Edit pattern</Button>
                <Button size="icon-sm" variant="ghost" aria-label="Show its page" title="Show its page" disabled={!d.pattern || !book} onClick={() => jump(book!.patternPages[ready.findIndex(p => titled.get(d.pattern!) === p)])}><Eye /></Button>
                <Button size="icon-sm" variant="ghost" aria-label="Download preview image" title="Download preview image" disabled={!d.pattern}
                  onClick={() => stitchedCanvas(d.pattern!, false, Math.max(6, Math.ceil(2000 / Math.max(d.pattern!.width, d.pattern!.height)))).toBlob(b => b && downloadBlob(b, `${safeFilename(d.title || "pattern")}.png`), "image/png")}><Download /></Button>
                <Button size="icon-sm" variant="ghost" aria-label="Move up" disabled={!i} onClick={() => move(i, -1)}><ArrowUp /></Button>
                <Button size="icon-sm" variant="ghost" aria-label="Move down" disabled={i === designs.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                <Button size="icon-sm" variant="destructive-ghost" aria-label="Remove design" onClick={() => removeDesigns(new Set([d.id]))}><Trash2 /></Button>
              </div>
            </li>)}
          </ul>}
        </ToolPanel>
        </div>
      </div>
    </main>
    {current?.pattern && <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-page" role="dialog" aria-modal="true" aria-label={`Edit ${current.title}`}>
      <Studio key={current.id} embed={{
        pattern: current.pattern, source: current.src, settings: current.editorSettings ?? conversion(current.settings, current.pattern.width),
        draft: current.draft, edited: current.edited,
        onDraft: draft => patch(current.id, { draft }),
        onCancel: () => { patch(current.id, { draft: undefined }); setEditing(null); },
        onDone: (pattern, s, src) => {
          patch(current.id, { draft: undefined, editorSettings: s, pattern: trimPattern(pattern), src, title: pattern.title || current.title, edited: true, settings: { width: Math.max(pattern.width, pattern.height), colors: s.colors } });
          setEditing(null);
        },
      }} />
    </div>}
  </div>;
}

// One PDF page as an image. The previous render stays visible until the rebuilt page is ready, so updates don't flash.
function PdfPage({ pdf, page }: { pdf: PDFDocumentProxy; page: number }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true;
    renderPdfPage(pdf, page, 1500).then(url => { if (active) setSrc(url); }).catch(() => {});
    return () => { active = false; };
  }, [pdf, page]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={`Page ${page}`} className="w-full bg-card ring-1 ring-black/10" /> : <div className="aspect-[17/22] w-full animate-pulse bg-card/70" />;
}
