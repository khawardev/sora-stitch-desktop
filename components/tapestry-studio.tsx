"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Eraser, ExternalLink, Grid3x3, Hand, Pipette, Redo2, RotateCcw, SquareDashedMousePointer } from "lucide-react";
import { Close, Edit as Pencil, Plus, Spinner, Undo, Upload } from "@/components/ui/icons";
import { StitchCanvas, type Tool } from "@/components/stitch-canvas";
import { besideSelection, copyRect, flipClip, pasteClip, type Floating, type Rect } from "@/lib/selection";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Input } from "@/components/ui/input";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { Slider } from "@/components/ui/slider";
import { Tabs, tabPanelProps } from "@/components/ui/segmented";
import { Alert } from "@/components/ui/status-alert";
import { Hint, ToolDisclosure, ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { downloadBlob, loadImage, readFile } from "@/lib/image";
import { applyTapestryOps, blankTapestry, cleanupColours, complexity, convertToTapestry, getPreset, PRESET_PALETTE, presetArtworkPrompt, presetConv, presetConvert, presetDiffers, presetGauge, presetRows, TAPESTRY_PRESETS, type PresetConv, type TapestryPreset, artworkColours, backgroundColour, hexToRgb, MAX_COLOURS, MAX_STITCHES, parseTapestry, tapestryFilename, tapestryStats, writtenRows, YARNS, yarnPreset, type TapestryOp, type TapestryPattern, FRAME_STYLES, type FrameStyle } from "@/lib/tapestry";
import { tapestryPdf, TAPESTRY_DOCS, type TapestryDoc } from "@/lib/tapestry-pdf";
import { tapestryFiles, tapestryPngSpec } from "@/lib/tapestry-files";
import { browserChartPng, pngCell } from "@/lib/craft-chart-png";
import { productSlug } from "@/lib/craft-pdf";
import { zipFiles } from "@/lib/zip";
import { createScrollVideo } from "@/lib/pattern-video";
import { renderTapestryHero, renderTapestryListing, tapestryCleanPreview, tapestryListingName, TAPESTRY_HERO_NAME, TAPESTRY_HERO_SQUARE_NAME, TAPESTRY_LISTING, TAPESTRY_MADE_BY_ME } from "@/lib/tapestry-listing";
import type { Pattern, PixelBuffer, Thread } from "@/lib/types";
import { useSettingsHistory } from "@/hooks/use-settings-history";
import { brand, DEFAULT_BRAND } from "@/lib/brand";
import { answerDraftQueries, bundleIds, draftInUse, listDrafts, loadDraft, migrateLegacy, newDraftId, saveDraft, setBundleIds, setTabDraft, tabDraft, type DraftInfo } from "@/lib/tapestry-drafts";
import { MAX_BUNDLE_DESIGNS } from "@/lib/bundle-prompt";
import { seoText, type SeoResult } from "@/lib/seo";
import { DEFAULT_TAPESTRY_KEYWORDS } from "@/lib/tapestry-seo";
import { nameTapestry, needsTapestryName } from "@/lib/tapestry-naming";
import { closestTapestryPreset } from "@/lib/tapestry";

// Tapestry crochet: image → single-crochet colour chart, hand-paint stitches, name the yarns, and download the
// customer package (pattern graph, graph on several pages, colour blocks, written instructions,
// numbered chart). Own file format (.tapestry.json) and browser autosave.
type View = "chart" | "written";
// The cross stitch editor's tools. Erase paints the background colour (a tapestry has no blank stitches).
const TOOLS = [
  { id: "pan", icon: Hand, label: "Move canvas", key: "Q", code: "KeyQ" },
  { id: "erase", icon: Eraser, label: "Erase (paints the background colour)", key: "W", code: "KeyW" },
  { id: "paint", icon: Pencil, label: "Paint", key: "E", code: "KeyE" },
  { id: "pick", icon: Pipette, label: "Pick colour", key: "R", code: "KeyR" },
  { id: "select", icon: SquareDashedMousePointer, label: "Select, move, flip and copy", key: "T", code: "KeyT" },
] as const;
type Conv = PresetConv;
const message = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";

// A tiny chart of each border preset on a blank panel (the same frame op as the real chart).
function FrameSwatch({ style }: { style: FrameStyle }) {
  return <canvas aria-hidden className="h-14 [image-rendering:pixelated]" ref={c => {
    if (!c) return;
    const b = blankTapestry(30, 40), p = applyTapestryOps({ ...b, cells: b.cells.map(() => 1) }, [{ op: "frame", style, colour: 0, width: 2 }]), ctx = c.getContext("2d")!;
    c.width = p.width; c.height = p.height;
    p.cells.forEach((v, i) => { ctx.fillStyle = p.palette[v].hex; ctx.fillRect(i % p.width, Math.floor(i / p.width), 1, 1); });
  }} />;
}

export function TapestryStudio() {
  const [pattern, setPatternState] = useState<TapestryPattern>(() => blankTapestry(40, 40));
  const [past, setPast] = useState<TapestryPattern[]>([]), [future, setFuture] = useState<TapestryPattern[]>([]);
  const [source, setSource] = useState<string | null>(null), [pixels, setPixels] = useState<PixelBuffer | null>(null);
  const [conv, setConv] = useState<Conv>({ width: 80, colours: 2, cleanup: true, crop: true, margins: false });
  const [yarnId, setYarnId] = useState("fingering");
  useSettingsHistory(pattern, { conv, yarnId }, s => { setConv(s.conv); setYarnId(s.yarnId); });
  const [blank, setBlank] = useState({ width: 40, height: 40 });
  const [border, setBorder] = useState(3);
  const [brush, setBrush] = useState(0), [view, setView] = useState<View>("chart");
  const [tool, setTool] = useState<Tool>("paint"), [brushSize, setBrushSize] = useState(1), [grid, setGrid] = useState(false);
  const [selection, setSelection] = useState<Rect | null>(null), [floating, setFloating] = useState<Floating | null>(null);
  const [paper, setPaper] = useState<"a4" | "letter">("a4"), [shop, setShop] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const draftId = useRef(newDraftId()), [drafts, setDrafts] = useState<DraftInfo[]>([]);
  // Bundle: several patterns (drafts) sold as one listing, packaged in one zip with one Etsy SEO.
  const [bundle, setBundleState] = useState<string[]>([]), [bundleName, setBundleName] = useState("");
  // Zip progress, as on the cross stitch page: the current step, the Etsy SEO status (runs alongside) and the result.
  // The seller's own photo of the finished piece (e.g. from ChatGPT): becomes the hero cover, photo 00 in the listing folder.
  const [hero, setHero] = useState<{ url: string; img: HTMLImageElement } | null>(null), [heroPreview, setHeroPreview] = useState<string[]>([]);
  const [step, setStep] = useState(""), [seoStatus, setSeoStatus] = useState(""), [done, setDone] = useState("");
  const projectInput = useRef<HTMLInputElement>(null);
  // Hand edits since the chart was last made from the picture/format (applying a format asks before replacing them).
  const edited = useRef(false);
  const [notice, setNotice] = useState("");
  const resetVersion = useRef(0);

  useEffect(() => {
    // This tab reopens its own draft after a reload; a new tab starts blank (other patterns are under Recent drafts).
    // A duplicated tab (same draft id, still open in the original tab) gets its own copy instead of sharing the draft.
    const stop = answerDraftQueries(() => draftId.current);
    const version = resetVersion.current;
    void (async () => {
      try {
        migrateLegacy(); const id = tabDraft(), saved = id && loadDraft(id);
        if (id && saved) {
          const inUse = await draftInUse(id);
          if (version !== resetVersion.current) return;
          if (inUse) { const copy = newDraftId(); draftId.current = copy; setTabDraft(copy); saveDraft(copy, saved); }
          else draftId.current = id;
          restore(saved);
        }
        setDrafts(listDrafts()); setBundleState(bundleIds().filter(b => loadDraft(b)));
      } catch { /* storage blocked: starts blank */ }
    })();
    return stop;
  }, []);
  // The latest pattern, for async work (AI naming during a zip) that finishes after the user moved on.
  const latest = useRef(pattern);
  useEffect(() => { latest.current = pattern; });
  // Saves a new title into the draft it belongs to: the open one (keeping edits made meanwhile) or, if the user has
  // since switched patterns, straight into that draft's storage, never into whatever is open now.
  function renameDraft(id: string, p: TapestryPattern, before: TapestryPattern) {
    const renamed = (current: TapestryPattern) => current.title === before.title && current.titleSource === before.titleSource
      ? { ...current, title: p.title, titleSource: p.titleSource } : current;
    if (id === draftId.current) setPattern(renamed(latest.current));
    else try { const stored = loadDraft(id); if (stored) saveDraft(id, renamed(stored)); } catch { /* storage full: the zip still uses the name */ }
  }
  // The tapestry chart in the cross stitch editor's shape (palette yarns as threads), drawn as flat colour blocks.
  const editorPattern = useMemo<Pattern>(() => ({ version: 1, title: pattern.title, width: pattern.width, height: pattern.height, cells: pattern.cells,
    palette: pattern.palette.map(y => ({ code: y.name, name: y.name, hex: y.hex, rgb: hexToRgb(y.hex) })), fabricCount: 14, strands: 2, notes: "", testStitched: false }), [pattern]);
  // Every pattern in the bundle, in order, with a thumbnail (the open one shows its live edits).
  const bundleItems = useMemo(() => bundle.flatMap(id => {
    const p = id === draftId.current ? pattern : loadDraft(id);
    return p ? [{ id, p, thumb: typeof document === "undefined" ? "" : tapestryCleanPreview(p, 240).toDataURL("image/png") }] : [];
  }), [bundle, pattern]);
  useEffect(() => { void Promise.resolve().then(() => setHeroPreview(hero ? [false, true].map(sq => renderTapestryHero(pattern, hero.img, 700, sq).toDataURL("image/jpeg", 0.85)) : [])); }, [hero, pattern]);
  // A reloaded chart may hold hand edits; its format's conversion settings come back with it.
  function restore(p: TapestryPattern) {
    setPatternState(p); edited.current = true;
    const pr = getPreset(p.preset); if (pr) setConv({ ...presetConv(pr), width: p.width, colours: Math.max(2, p.palette.length) });
  }
  function setPattern(next: TapestryPattern) {
    setPatternState(next);
    if (brush >= next.palette.length) setBrush(0);
    try { saveDraft(draftId.current, next); setTabDraft(draftId.current); if (!drafts.some(d => d.id === draftId.current)) setDrafts(listDrafts()); } catch { setError("Not saved in this browser: storage is full. Download the project file to keep it."); }
  }
  // A new pattern (picture, blank, project file, or a draft from the list) gets its own autosave slot and undo history.
  function switchDraft(id = newDraftId()) { draftId.current = id; setTabDraft(id); setPast([]); setFuture([]); setHero(null); setDone(""); setSelection(null); setFloating(null); }
  function resetEditor() {
    if (busy || !window.confirm("Reset the editor? This clears the current picture, chart, settings, hero photo and bundle selection. Saved patterns remain in Recent drafts.")) return;
    resetVersion.current++;
    switchDraft();
    setSource(null); setPixels(null); setHeroPreview([]);
    setConv({ width: 80, colours: 2, cleanup: true, crop: true, margins: false });
    setYarnId("fingering"); setBlank({ width: 40, height: 40 }); setBorder(3);
    setBrush(0); setBrushSize(1); setTool("paint"); setView("chart"); setGrid(false);
    setPaper("a4"); setShop(""); setBundleName("");
    setError(""); setNotice(""); setStep(""); setSeoStatus("");
    setBundle([]);
    edited.current = false;
    if (projectInput.current) projectInput.current.value = "";
    setPattern(blankTapestry(40, 40));
  }
  async function openDraft(id: string) {
    const version = resetVersion.current;
    const p = loadDraft(id); if (!p) { setError("That draft could not be opened."); setDrafts(listDrafts()); return; }
    if (id !== draftId.current && await draftInUse(id)) { setError("That pattern is open in another tab. Switch to that tab to edit it."); return; }
    if (version !== resetVersion.current) return;
    switchDraft(id); setPixels(null); setSource(null); restore(p);
  }
  function commit(next: TapestryPattern, before = pattern) { setPast(l => [...l.slice(-49), before]); setFuture([]); setPattern(next); }
  const undo = () => { const prev = past[past.length - 1]; if (!prev) return; setPast(past.slice(0, -1)); setFuture([pattern, ...future]); setPattern(prev); };
  const redo = () => { const [next, ...rest] = future; if (!next) return; setFuture(rest); setPast([...past, pattern]); setPattern(next); };
  // Keyboard, as in the cross stitch editor: Q W E R T tools (physical keys, any layout), G grid, Ctrl/Cmd Z undo
  // (Shift or Y redo), Escape drops the selection. Ignored while typing in a field or on the Written tab.
  const keys = useRef({ undo, redo, view });
  useEffect(() => { keys.current = { undo, redo, view }; });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement).closest("input,textarea,select,[contenteditable=true]") || keys.current.view !== "chart") return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && (k === "z" || k === "y")) { e.preventDefault(); if (k === "y" || e.shiftKey) keys.current.redo(); else keys.current.undo(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.key === "Escape") { setSelection(null); setFloating(null); return; }
      if (e.code === "KeyG") { e.preventDefault(); setGrid(g => !g); return; }
      const t = TOOLS.find(t => t.code === e.code);
      if (t) { e.preventDefault(); setTool(t.id); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // The border preset lives in the pattern (pattern.frame), so picking another swaps it and Remove works after reloads too.
  const applyFrame = (style: FrameStyle) => op({ op: "frame", style, colour: brush, width: border });
  const removeFrame = () => op({ op: "unframe" });
  const op = (...ops: TapestryOp[]) => { try { commit(applyTapestryOps(pattern, ops)); edited.current = true; } catch (e) { setError(message(e)); } };

  function reconvert(px: PixelBuffer, c: Conv, base: TapestryPattern) {
    const pr = getPreset(base.preset), o = pr ? presetConvert(pr, c, base.gauge) : { width: c.width, colours: c.colours, cleanup: c.cleanup, crop: c.crop };
    try {
      const next = convertToTapestry(px, o, base);
      commit(next); edited.current = false;
    } catch (e) { setError(message(e)); }
  }
  function applyPreset(pr: TapestryPreset) {
    if (edited.current && !window.confirm(`Applying ${pr.label} re-makes the chart and replaces your hand edits. Undo brings them back. Continue?`)) return;
    const c = { ...presetConv(pr), colours: pixels ? artworkColours(pixels) : 2 }, gauge = presetGauge(), base: TapestryPattern = { ...pattern, preset: pr.id, gauge, worked: "flat" };
    setConv(c); setYarnId("fingering");
    if (pixels) return reconvert(pixels, c, base);
    const b = blankTapestry(pr.width, presetRows(pr.width, pr.ratio, gauge), pattern.title, gauge);
    commit({ ...b, titleSource: pattern.titleSource, preset: pr.id, palette: PRESET_PALETTE.map(y => ({ ...y })), cells: b.cells.map(() => 1) }); edited.current = false;
  }
  function copyPrompt(pr: TapestryPreset) {
    navigator.clipboard.writeText(presetArtworkPrompt(pr)).then(() => setNotice("Artwork prompt copied. Generate the image elsewhere, then upload it under Picture."), () => setError("Could not copy: your browser blocked the clipboard."));
  }
  const changeConv = (c: Conv) => { setConv(c); if (pixels) reconvert(pixels, c, pattern); };
  async function pick(file: File) {
    const version = resetVersion.current;
    setError("");
    try {
      const url = await readFile(file), px = await loadImage(url);
      if (version !== resetVersion.current) return;
      setSource(url); setPixels(px); switchDraft();
      // Each upload selects its own closest panel format, regardless of the previous pattern's shape.
      const pr = closestTapestryPreset(px), c = { ...presetConv(pr), colours: artworkColours(px) };
      setConv(c); setYarnId("fingering"); setGrid(false);
      reconvert(px, c, { ...pattern, preset: pr.id, gauge: presetGauge(), worked: "flat", title: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || "Crochet tapestry pattern", titleSource: "upload" });
      setPast([]); // a new picture starts a new draft: Undo never brings back the previous pattern into it
    } catch (e) { if (version === resetVersion.current) setError(message(e)); }
  }
  function setGauge(id: string) {
    setYarnId(id);
    if (id === "custom") return;
    const gauge = yarnPreset(id);
    if (pixels) reconvert(pixels, conv, { ...pattern, gauge }); else setPattern({ ...pattern, gauge });
  }

  // Editor edits: erased stitches (-1) become the background colour.
  function commitCells(cells: number[]) {
    const bg = backgroundColour(pattern);
    commit({ ...pattern, cells: cells.map(c => c < 0 ? bg : c) }); edited.current = true;
  }
  function flip(axis: "horizontal" | "vertical") {
    if (floating) { setFloating({ ...floating, clip: flipClip(floating.clip, axis) }); return; }
    if (!selection) return;
    setFloating({ clip: flipClip(copyRect(pattern.cells, pattern.width, selection), axis), ...besideSelection(selection, axis, pattern.width, pattern.height) });
    setNotice("Flipped copy ready. Drag it into place, then Paste.");
  }
  function pasteFloating() {
    if (!floating) return;
    const { clip, left, top } = floating;
    commitCells(pasteClip(pattern.cells, pattern.width, pattern.height, clip, left, top, floating.overlay));
    setFloating(null);
    const x = Math.max(0, left), y = Math.max(0, top);
    setSelection({ x, y, w: Math.max(1, Math.min(left + clip.w, pattern.width) - x), h: Math.max(1, Math.min(top + clip.h, pattern.height) - y) });
  }
  // One colour inside the selection becomes another (added to the key if new).
  function recolorSelection(from: number, thread: Thread) {
    if (!selection) return;
    const palette = pattern.palette.map(y => ({ ...y }));
    let to = palette.findIndex(y => y.hex.toLowerCase() === thread.hex.toLowerCase());
    if (to < 0) { if (palette.length >= MAX_COLOURS) { setError(`A tapestry can have at most ${MAX_COLOURS} colours.`); return; } palette.push({ name: thread.name, hex: thread.hex, yarn: "" }); to = palette.length - 1; }
    if (to === from) return;
    const { x, y, w, h } = selection, cells = [...pattern.cells];
    for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) { const i = row * pattern.width + col; if (cells[i] === from) cells[i] = to; }
    commit({ ...pattern, palette, cells }); edited.current = true;
  }


  async function download(kind: "zip" | TapestryDoc | "png" | "txt" | "json" | "listing" | "clean" | "hero" | "heroSquare" | "video") {
    setError(""); setDone(""); setBusy(true);
    // Lets React paint the step before the next synchronous render (PDFs, photos) blocks the page.
    const progress = (m: string) => { setStep(m); return new Promise(r => setTimeout(r, 0)); };
    try {
      // An uploaded file's name ("fe2b21cb 5b26…", "IMG_2041") is no product name: name the design from its chart first,
      // so every file, the PDFs, the zip and the SEO carry it. A title the user typed is kept.
      let p = pattern;
      const id = draftId.current;
      if (kind !== "json" && kind !== "clean" && needsTapestryName(p)) {
        await progress("Naming the design");
        p = await nameTapestry(p, designName); renameDraft(id, p, pattern);
      }
      const slug = productSlug(p.title, "tapestry-crochet"), o = { paper, shop: shop.trim() || brand().name };
      // Everything for the listing in one zip, like the cross stitch export: package files, mockups folder, SEO.
      if (kind === "zip") {
        const seo = withSeo(o.shop) ? listingSeo(p, () => requestSeo(p, o.shop)) : null;
        await progress(`Preparing ${TAPESTRY_DOCS.length} pattern PDFs and the numbered chart`);
        // The buyer deliverables in their own folder; listing photos and SEO stay outside it.
        const files = (await tapestryFiles(p, browserChartPng, o)).map(f => ({ ...f, name: `${slug}-order-download/${f.name}` }));
        files.push(...await listingPhotos(p, o.shop, progress)); // listing photos sit in the zip's main folder; only the buyer files get a folder
        if (seo) { await progress("Waiting for Etsy SEO"); files.push({ name: `${slug}-etsy-seo.txt`, data: new TextEncoder().encode(seoText(await seo)) }); }
        await progress("Zipping files");
        downloadBlob(zipFiles(files), `${slug}-tapestry-pattern.zip`);
        setDone(`All files ready in one zip: ${TAPESTRY_DOCS.length} PDFs and the numbered chart in the ${slug}-order-download folder, ${TAPESTRY_LISTING.length + (hero ? 2 : 0)} listing photos, the 1:1 video${seo ? " and the Etsy SEO text" : ""} in the main folder.`);
      }
      else if (kind === "png") downloadBlob(new Blob([(await browserChartPng(tapestryPngSpec(p), pngCell(p.width, p.height))) as BlobPart], { type: "image/png" }), `${slug}-numbered-chart.png`);
      else if (kind === "video") { const v = await listingVideo(p, o.shop, progress); downloadBlob(v.blob, `${slug}-video.${v.extension}`); setDone("Listing video ready (1:1)."); }
      else if (kind === "hero") { if (hero) downloadBlob(await canvasBlob(renderTapestryHero(p, hero.img), "image/jpeg"), `${slug}-hero-cover.jpg`); }
      else if (kind === "heroSquare") { if (hero) downloadBlob(await canvasBlob(renderTapestryHero(p, hero.img, 2000, true), "image/jpeg"), `${slug}-hero-square.jpg`); }
      else if (kind === "clean") downloadBlob(await canvasBlob(tapestryCleanPreview(p), "image/png"), `${slug}-preview.png`);
      else if (kind === "listing") {
        const seo = withSeo(o.shop) ? listingSeo(p, () => requestSeo(p, o.shop)) : null, files = await listingPhotos(p, o.shop, progress);
        if (seo) { await progress("Waiting for Etsy SEO"); files.push({ name: `${slug}-etsy-seo.txt`, data: new TextEncoder().encode(seoText(await seo)) }); }
        downloadBlob(zipFiles(files), `${slug}-listing.zip`);
        setDone(`Listing zip ready: ${TAPESTRY_LISTING.length + (hero ? 2 : 0)} photos, the 1:1 video${seo ? " and the Etsy SEO text" : ""}.`);
      }
      else if (kind === "txt") downloadBlob(new Blob([[p.title, "", ...writtenRows(p)].join("\n")], { type: "text/plain" }), `${slug}-written-instructions.txt`);
      else if (kind === "json") downloadBlob(new Blob([JSON.stringify(p)], { type: "application/json" }), `${tapestryFilename(p.title)}.tapestry.json`);
      else downloadBlob(tapestryPdf(kind, p, o).output("blob"), `${slug}-${TAPESTRY_DOCS.find(d => d.id === kind)!.file}.pdf`);
    } catch (e) { setError(message(e)); } finally { setBusy(false); setStep(""); setSeoStatus(""); }
  }
  async function designName(p: TapestryPattern) {
    const image = tapestryCleanPreview(p, 512).toDataURL("image/png");
    const response = await fetch("/api/pattern-name", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image }) });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.name) throw new Error(`Could not name the design (${data?.error || "try again"}). Type a title under Pattern instead.`);
    return String(data.name);
  }
  async function pickHero(file: File) {
    const version = resetVersion.current;
    try { const url = await readFile(file), img = new Image(); img.src = url; await img.decode(); if (version === resetVersion.current) setHero({ url, img }); }
    catch (e) { if (version === resetVersion.current) setError(`Could not open the photo: ${message(e)}`); }
  }
  async function listingPhotos(p: TapestryPattern, shopName: string, progress: (m: string) => Promise<unknown>) {
    const files = [];
    if (hero) {
      await progress("Creating hero cover from your photo");
      files.push({ name: `${TAPESTRY_HERO_NAME}.jpg`, data: new Uint8Array(await (await canvasBlob(renderTapestryHero(p, hero.img), "image/jpeg")).arrayBuffer()) });
      files.push({ name: `${TAPESTRY_HERO_SQUARE_NAME}.jpg`, data: new Uint8Array(await (await canvasBlob(renderTapestryHero(p, hero.img, 2000, true), "image/jpeg")).arrayBuffer()) });
    }
    for (let i = 0; i < TAPESTRY_LISTING.length; i++) {
      await progress(`Creating listing photo ${i + 1} of ${TAPESTRY_LISTING.length}: ${TAPESTRY_LISTING[i].label}`);
      files.push({ name: `${tapestryListingName(i)}.jpg`, data: new Uint8Array(await (await canvasBlob(renderTapestryListing(p, TAPESTRY_LISTING[i].id, 2000, shopName), "image/jpeg")).arrayBuffer()) });
    }
    // The 1:1 video last, numbered after the photos (Etsy's video slot).
    const video = await listingVideo(p, shopName, progress);
    files.push({ name: `${String(TAPESTRY_LISTING.length + 1).padStart(2, "0")}-video.${video.extension}`, data: new Uint8Array(await video.blob.arrayBuffer()) });
    // The made-by-me clip is SoraStitch's own; other shops don't get it.
    if (shopName === DEFAULT_BRAND.name) {
      await progress("Adding the made-by-me video");
      const clip = await fetch(TAPESTRY_MADE_BY_ME.path);
      if (!clip.ok) throw new Error("The made-by-me video could not be loaded. Reload the page and try again.");
      files.push({ name: TAPESTRY_MADE_BY_ME.name, data: new Uint8Array(await clip.arrayBuffer()) });
    }
    const slug = productSlug(p.title, "tapestry-crochet");
    return files.map(f => ({ ...f, name: `${slug}-${f.name}` }));
  }
  // 1:1 listing video like the cross stitch one: the finished piece (your hero photo when uploaded, else the clean
  // preview), then the pattern graph PDF's pages scrolling past.
  function listingVideo(p: TapestryPattern, shopName: string, progress: (m: string) => Promise<unknown>) {
    const makePreview = () => {
      if (!hero) return tapestryCleanPreview(p, 1600);
      const c = document.createElement("canvas"); c.width = hero.img.naturalWidth; c.height = hero.img.naturalHeight; c.getContext("2d")!.drawImage(hero.img, 0, 0); return c;
    };
    return createScrollVideo(new Uint8Array(tapestryPdf("graph", p, { paper, shop: shopName }).output("arraybuffer")), makePreview, shopName, m => void progress(`Video: ${m.replace(/…$/, "")}`));
  }
  // Etsy SEO (title, description, 13 tags), started first so it runs while the files render; retried, and no zip is made without it.
  function listingSeo(p: TapestryPattern, request: () => Promise<SeoResult>) {
    const seo = (async () => {
      for (let attempt = 1; ; attempt++) {
        setSeoStatus(attempt === 1 ? "Writing Etsy SEO: title, description and 13 tags" : `Etsy SEO: retrying (attempt ${attempt} of 3)`);
        try { const r = await request(); setSeoStatus("Etsy SEO ready"); return r; }
        catch (e) { if (attempt >= 3) { setSeoStatus(""); throw new Error(`Etsy SEO could not be written, so no zip was made: ${message(e)}`); } }
      }
    })();
    seo.catch(() => {}); // awaited by the caller; avoids an unhandled rejection meanwhile
    return seo;
  }
  async function requestSeo(p: TapestryPattern, shopName: string): Promise<SeoResult> {
    const form = new FormData();
    form.append("craft", "tapestry"); form.append("tapestry", JSON.stringify(p)); form.append("title", p.title);
    form.append("keywords", JSON.stringify(DEFAULT_TAPESTRY_KEYWORDS)); form.append("shop", shopName);
    const response = await fetch("/api/seo", { method: "POST", body: form }), data = await response.json().catch(() => null);
    if (!response.ok || !data?.title) throw new Error(data?.error || "SEO generation failed. Please retry.");
    return data;
  }
  function setBundle(ids: string[]) { setBundleState(ids); try { setBundleIds(ids); } catch { setError("The bundle could not be saved in this browser."); } }
  function addToBundle() {
    if (bundle.length >= MAX_BUNDLE_DESIGNS) { setError(`A bundle holds up to ${MAX_BUNDLE_DESIGNS} patterns.`); return; }
    try { saveDraft(draftId.current, pattern); setTabDraft(draftId.current); setDrafts(listDrafts()); } catch { setError("Not saved in this browser: storage is full."); return; }
    setBundle([...bundle, draftId.current]);
  }
  // One zip for the whole bundle: every pattern's buyer files in its own numbered folder inside one order-download
  // folder (upload that as the Etsy digital file), a listing folder of mockups and one Etsy SEO.
  async function downloadBundle() {
    setError(""); setDone(""); setBusy(true);
    const progress = (m: string) => { setStep(m); return new Promise(r => setTimeout(r, 0)); };
    try {
      const list: TapestryPattern[] = [];
      for (const [i, it] of bundleItems.entries()) {
        let p = it.p;
        if (needsTapestryName(p)) {
          await progress(`Naming design ${i + 1} of ${bundleItems.length}`);
          p = await nameTapestry(p, designName);
          renameDraft(it.id, p, it.p);
        }
        list.push(p);
      }
      const name = bundleName.trim() || "Tapestry Crochet Pattern Bundle", slug = productSlug(name, "tapestry-crochet-bundle"), o = { paper, shop: shop.trim() || brand().name };
      const previews = list.map(p => tapestryCleanPreview(p, 512).toDataURL("image/jpeg", 0.85));
      const seo = !withSeo(o.shop) ? null : listingSeo(list[0], async () => {
        const response = await fetch("/api/bundle/seo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ craft: "tapestry", title: bundleName.trim(), tapestries: list, previews, keywords: DEFAULT_TAPESTRY_KEYWORDS, shop: o.shop }) });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.title) throw new Error(data?.error || "SEO generation failed. Please retry.");
        return data as SeoResult;
      });
      const files: { name: string; data: Uint8Array }[] = [];
      for (const [i, p] of list.entries()) {
        const folder = `${String(i + 1).padStart(2, "0")}-${productSlug(p.title, "tapestry-crochet")}`;
        await progress(`Pattern ${i + 1} of ${list.length}: ${TAPESTRY_DOCS.length} PDFs and the numbered chart`);
        files.push(...(await tapestryFiles(p, browserChartPng, o)).map(f => ({ ...f, name: `${slug}-order-download/${folder}/${f.name}` })));
      }
      // Listing mockups as for a single pattern (your hero photo when uploaded, infographics, 1:1 video), shown for the
      // open pattern when it is in the bundle, else the first one.
      const shown = list[Math.max(0, bundleItems.findIndex(it => it.id === draftId.current))];
      files.push(...await listingPhotos(shown, o.shop, progress));
      if (seo) { await progress("Waiting for Etsy SEO"); files.push({ name: `${slug}-etsy-seo.txt`, data: new TextEncoder().encode(seoText(await seo)) }); }
      await progress("Zipping files");
      downloadBlob(zipFiles(files), `${slug}.zip`);
      setDone(`Bundle zip ready: ${list.length} patterns, each in its own folder inside ${slug}-order-download, listing mockups and the 1:1 video (of ${shown.title})${seo ? " and one Etsy SEO for the bundle" : ""} in the main folder.`);
    } catch (e) { setError(message(e)); } finally { setBusy(false); setStep(""); setSeoStatus(""); }
  }
  // Etsy SEO file in zips is SoraStitch's only for now; other shops (Fable & Row) skip it. The SEO code stays.
  const withSeo = (shop: string) => shop === DEFAULT_BRAND.name;
  const canvasBlob = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((ok, fail) => c.toBlob(b => (b ? ok(b) : fail(new Error("Could not make the image."))), type, 0.9));
  async function importProject(file: File) {
    const version = resetVersion.current;
    try { const p = parseTapestry(JSON.parse(await file.text())); if (version !== resetVersion.current) return; switchDraft(); setPattern(p); restore(p); setPixels(null); setSource(null); } catch (e) { if (version === resetVersion.current) setError(`Could not open the project: ${message(e)}`); }
  }

  const frameStyle = pattern.frame?.style;
  const s = tapestryStats(pattern), pr = getPreset(pattern.preset), custom = presetDiffers(pattern, conv);
  const level = complexity(pattern);
  const strays = cleanupColours(pattern.cells, pattern.width, pattern.height).filter((v, i) => v !== pattern.cells[i]).length;
  return (
    <ToolLayout columns="three" fill>
      <ToolSidebar>
        <ToolPanel title="Picture" meta={<div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => window.open(location.href, "_blank", "noopener")} aria-label="Open in new tab"><ExternalLink />New tab</Button><Button variant="ghost" size="sm" disabled={busy} onClick={resetEditor} aria-label="Reset editor"><RotateCcw />Reset</Button></div>}>
          <ImageDropzone square id="tapestry-image" image={source} label="Upload a picture" replaceLabel="Replace picture" onFile={f => void pick(f)} hint="PNG, JPG, WebP or AVIF" />
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Project format">
            {TAPESTRY_PRESETS.map(f => (
              <button key={f.id} type="button" role="radio" aria-checked={pattern.preset === f.id} onClick={() => applyPreset(f)}
                className={`grid min-h-11 content-center gap-1 rounded-control border p-2 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${pattern.preset === f.id ? "border-primary bg-tint text-primary" : "border-border"}`}>
                <span className="text-base font-medium">{f.label} · {f.ratio.width}:{f.ratio.height}</span>
                <span className="text-base text-muted-foreground tabular-nums">{f.canvas.width} × {f.canvas.height} px</span>
              </button>
            ))}
          </div>
          <fieldset disabled={!pixels} className="grid min-w-0 gap-3" aria-label="Picture conversion settings">
            <label className="grid gap-1 text-base">Colours: {conv.colours}<Slider disabled={!pixels} min={2} max={MAX_COLOURS} value={conv.colours} onValueChange={v => setConv({ ...conv, colours: v as number })} onValueCommitted={v => changeConv({ ...conv, colours: v as number })} /></label>
            <label className="flex items-center gap-2 text-base"><Checkbox disabled={!pixels} checked={conv.cleanup} onCheckedChange={v => changeConv({ ...conv, cleanup: v === true })} />Remove stray stitches</label>
            <label className="flex items-center gap-2 text-base"><Checkbox disabled={!pixels} checked={conv.crop} onCheckedChange={v => changeConv({ ...conv, crop: v === true })} />Crop to the design</label>
            <label className="flex items-center gap-2 text-base"><Checkbox disabled={!pixels || !pr} checked={conv.margins} onCheckedChange={v => changeConv({ ...conv, margins: v === true })} />Fit artwork within margins ({Math.round((pr?.margin ?? 0.1) * 100)}%)</label>
          </fieldset>
          {!pixels ? <Hint>Upload a picture to adjust colours, cleanup, crop and margins.</Hint> : null}
        </ToolPanel>
        <ToolPanel title="Border" meta={frameStyle ? FRAME_STYLES.find(f => f.id === frameStyle)?.label : "None"}>
          <label className="grid gap-1 text-base">Band width (stitches)<Input type="number" min={1} max={20} value={border} onChange={e => setBorder(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} /></label>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Border style">
            {FRAME_STYLES.map(f => (
              <button key={f.id} type="button" title={f.blurb} aria-pressed={frameStyle === f.id} onClick={() => applyFrame(f.id)}
                className={`grid justify-items-center gap-1 rounded-control border p-1.5 text-center text-sm ${frameStyle === f.id ? "border-foreground ring-2 ring-foreground" : "border-border"}`}>
                <FrameSwatch style={f.id} />{f.label}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" disabled={!frameStyle} onClick={removeFrame}>Remove border</Button>
          <Hint>Uses the brush colour. The chart grows by the border, so the design is never cut; corners only cover background. Pick another style to swap it.</Hint>
        </ToolPanel>
        <ToolDisclosure title="Colour palette & yarn names">
          {pattern.palette.map((y, i) => (
            <div key={i} className="grid grid-cols-[auto_1fr] items-center gap-2">
              <input type="color" aria-label={`${y.name} colour`} value={y.hex} onChange={e => op({ op: "yarn", colour: i, hex: e.target.value })} className="h-8 w-10 cursor-pointer rounded" />
              <div className="grid gap-1">
                <Input aria-label="Colour name" value={y.name} maxLength={40} onChange={e => setPattern({ ...pattern, palette: pattern.palette.map((v, k) => k === i ? { ...v, name: e.target.value } : v) })} />
                <Input aria-label="Yarn" placeholder="Yarn (brand, colour number)" value={y.yarn} maxLength={80} onChange={e => setPattern({ ...pattern, palette: pattern.palette.map((v, k) => k === i ? { ...v, yarn: e.target.value } : v) })} />
                <span className="text-base text-muted-foreground tabular-nums">{s.totals[i]} sc · ~{s.yarn[i].yards} yd</span>
              </div>
            </div>
          ))}
          <Button variant="ghost" size="sm" disabled={pattern.palette.length >= MAX_COLOURS} onClick={() => { op({ op: "addColour", name: `Colour ${pattern.palette.length + 1}`, hex: "#888888" }); setBrush(pattern.palette.length); }}>Add colour</Button>
        </ToolDisclosure>
        <ToolDisclosure title="More picture settings">
          {pixels ? (
            <>
              <label className="grid gap-1 text-base">Width in stitches: {conv.width}<Slider min={20} max={250} value={conv.width} onValueChange={v => setConv({ ...conv, width: v as number })} onValueCommitted={v => changeConv({ ...conv, width: v as number })} /></label>
              <Hint>Changing picture settings re-converts the artwork. Undo restores your edits.</Hint>
            </>
          ) : null}
          <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <label className="grid gap-1 text-base">Stitches<Input type="number" min={5} max={MAX_STITCHES} value={blank.width} onChange={e => setBlank({ ...blank, width: Number(e.target.value) })} /></label>
            <label className="grid gap-1 text-base">Rows<Input type="number" min={5} max={MAX_STITCHES} value={blank.height} onChange={e => setBlank({ ...blank, height: Number(e.target.value) })} /></label>
            <Button variant="outline" onClick={() => { switchDraft(); setPixels(null); setSource(null); setPattern({ ...blankTapestry(blank.width, blank.height, pattern.title, pattern.gauge), worked: pattern.worked }); edited.current = false; }}>Blank</Button>
          </div>
          {pr ? (
            <>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm tabular-nums">
                <dt className="text-muted-foreground">Format</dt><dd>{pr.label}{custom ? " (Custom)" : ""}</dd>
                <dt className="text-muted-foreground">Artwork</dt><dd>{pr.canvas.width} × {pr.canvas.height} px</dd>
                <dt className="text-muted-foreground">Panel</dt><dd>{pr.ratio.width}:{pr.ratio.height} target, actual 1:{(s.inches.height / s.inches.width).toFixed(2)}</dd>
                <dt className="text-muted-foreground">Chart</dt><dd>{pattern.width} sts × {pattern.height} rows</dd>
                <dt className="text-muted-foreground">Finished</dt><dd>≈ {s.inches.width.toFixed(1)}&quot; × {s.inches.height.toFixed(1)}&quot; ({s.cm.width.toFixed(0)} × {s.cm.height.toFixed(0)} cm)</dd>
                <dt className="text-muted-foreground">Gauge</dt><dd>{pattern.gauge.stitchesPerInch} sc/in, {pattern.gauge.rowsPerInch} rows/in (estimate)</dd>
                <dt className="text-muted-foreground">Yarn</dt><dd>{pattern.palette.map(y => y.yarn || y.name).join("; ")}</dd>
                <dt className="text-muted-foreground">Stitch</dt><dd>Single crochet (US), flat, straight bottom</dd>
              </dl>
              <Button variant="outline" onClick={() => copyPrompt(pr)}>Copy artwork prompt</Button>
              {notice ? <Hint>{notice}</Hint> : null}
              <Hint>Size is the panel only (no rod or cord), estimated from the gauge: swatch first. Whole stitches and rows can shift the ratio slightly.</Hint>
              <Button variant="ghost" size="sm" onClick={() => commit({ ...pattern, preset: undefined })}>Use free size instead</Button>
            </>
          ) : <Hint>Pick a format to set the panel shape, chart size and two-colour yarns together.</Hint>}
        </ToolDisclosure>
        <ToolDisclosure title="Yarn & gauge">
          <Select value={yarnId} onChange={e => setGauge(e.target.value)}>
            {YARNS.map(y => <option key={y.id} value={y.id}>{y.yarn} · {y.stitchesPerInch} sc/in</option>)}
            <option value="custom">Custom gauge</option>
          </Select>
          {yarnId === "custom" ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="grid gap-1 text-base">Stitches / inch<Input type="number" step={0.1} min={1} max={14} value={pattern.gauge.stitchesPerInch} onChange={e => setPattern({ ...pattern, gauge: { ...pattern.gauge, stitchesPerInch: Math.max(1, Number(e.target.value) || 1) } })} /></label>
              <label className="grid gap-1 text-base">Rows / inch<Input type="number" step={0.1} min={1} max={14} value={pattern.gauge.rowsPerInch} onChange={e => setPattern({ ...pattern, gauge: { ...pattern.gauge, rowsPerInch: Math.max(1, Number(e.target.value) || 1) } })} /></label>
              <label className="col-span-2 grid gap-1 text-base">Yarn<Input value={pattern.gauge.yarn} onChange={e => setPattern({ ...pattern, gauge: { ...pattern.gauge, yarn: e.target.value } })} /></label>
              <label className="col-span-2 grid gap-1 text-base">Hook<Input value={pattern.gauge.hook} onChange={e => setPattern({ ...pattern, gauge: { ...pattern.gauge, hook: e.target.value } })} /></label>
            </div>
          ) : <Hint>Hook {pattern.gauge.hook}.</Hint>}
          <label className="grid gap-1 text-base">Worked<Select value={pattern.worked} onChange={e => setPattern({ ...pattern, worked: e.target.value as TapestryPattern["worked"] })}><option value="flat">Flat (RS right to left, WS left to right)</option><option value="round">In the round (every round right to left)</option></Select></label>
          <Hint>Finished about {s.inches.width.toFixed(1)}&quot; × {s.inches.height.toFixed(1)}&quot; ({s.cm.width.toFixed(0)} × {s.cm.height.toFixed(0)} cm).</Hint>
        </ToolDisclosure>
      </ToolSidebar>

      <ToolWorkspace canvas>
        <div className="flex flex-wrap items-center gap-2 p-2">
          <Tabs id="tapestry-view" value={view} onValueChange={setView} items={[{ value: "chart", label: "Chart" }, { value: "written", label: "Written" }]} />
          {view === "chart" ? (
            <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Brush colour">
              {pattern.palette.map((y, i) => (
                <button key={i} type="button" role="radio" aria-checked={brush === i} aria-label={y.name} title={y.name} onClick={() => setBrush(i)}
                  className={`size-7 rounded-md border ${brush === i ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : ""}`} style={{ background: y.hex }} />
              ))}
            </div>
          ) : null}
          <Button size="icon" variant="ghost" aria-label="Undo" disabled={!past.length} onClick={undo}><Undo /></Button>
          <Button size="icon" variant="ghost" aria-label="Redo" disabled={!future.length} onClick={redo}><Redo2 /></Button>
          {view === "chart" ? (
            <div className="flex items-center gap-1" aria-label="Editing tools">
              {TOOLS.map(t => <Button key={t.id} size="icon" variant={tool === t.id ? "secondary" : "ghost"} aria-label={t.label} title={`${t.label} (${t.key})`} aria-keyshortcuts={t.key} aria-pressed={tool === t.id} onClick={() => setTool(t.id)}><t.icon /></Button>)}
              <Button size="icon" variant={grid ? "secondary" : "ghost"} aria-label="Grid lines" title="Grid lines on/off (G)" aria-keyshortcuts="G" aria-pressed={grid} onClick={() => setGrid(g => !g)}><Grid3x3 /></Button>
              {tool === "paint" || tool === "erase" ? (
                <Select width="auto" size="sm" aria-label="Brush size" title="Brush size" value={brushSize} onChange={e => setBrushSize(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}×{n}</option>)}
                </Select>
              ) : null}
            </div>
          ) : null}
          <Select width="auto" size="sm" value="" onChange={e => { const v = e.target.value; e.target.value = ""; if (v.startsWith("replace-")) op({ op: "replace", from: Number(v.slice(8)), to: brush }); else if (v === "cleanup" || v === "invert") op({ op: v }); else if (v.startsWith("flip-")) op({ op: "flip", axis: v.slice(5) as "horizontal" | "vertical" }); else if (v) op({ op: "mirror", direction: v as "left-to-right" }); }}>
            <option value="">Transform…</option><option value="cleanup">Remove stray stitches</option><option value="invert">Invert colours (light ↔ dark)</option>
            <option value="flip-horizontal">Flip left ↔ right</option><option value="flip-vertical">Flip top ↕ bottom</option>
            <option value="left-to-right">Mirror left half → right</option><option value="right-to-left">Mirror right half → left</option>
            <option value="top-to-bottom">Mirror top half → bottom</option><option value="bottom-to-top">Mirror bottom half → top</option>
            {pattern.palette.map((y, i) => i === brush ? null : <option key={i} value={`replace-${i}`}>Replace all {y.name} with {pattern.palette[brush]?.name}</option>)}
          </Select>
        </div>
        {error ? <Alert variant="error" onDismiss={() => setError("")}>{error}</Alert> : null}
        {view === "written" ? (
          <div {...tabPanelProps("tapestry-view", view)} className="min-h-0 flex-1 overflow-auto rounded-panel bg-panel p-3">
            <pre className="max-w-4xl whitespace-pre-wrap font-mono text-sm leading-relaxed">{writtenRows(pattern).join("\n")}</pre>
          </div>
        ) : (
          <div {...tabPanelProps("tapestry-view", view)} className="flex min-h-0 flex-1 flex-col">
            <StitchCanvas pattern={editorPattern} mode="blocks" grid={grid} background="white" tool={tool} color={Math.min(brush, pattern.palette.length - 1)} brush={brushSize}
              fitKey={`${pattern.width}x${pattern.height}:${resetVersion.current}`} onCommit={commitCells} onPick={c => { setBrush(c); setTool("paint"); }}
              selection={selection} onSelect={setSelection} floating={floating} onFloatingChange={setFloating} onFlip={flip} onPasteFloating={pasteFloating} onRecolorSelection={recolorSelection} />
          </div>
        )}
      </ToolWorkspace>

      <ToolSidebar>
        <ToolPanel title="Preview & package">
          <Button variant="outline" disabled={busy} onClick={() => void download("clean")}><Download />Clean preview PNG</Button>
          <div className="grid gap-2">
            <span className="text-base font-medium">Hero mockup photo</span>
            <ImageDropzone compact id="tapestry-hero" image={hero?.url ?? null} label="Upload hero photo" replaceLabel="Replace hero photo" onFile={f => void pickHero(f)} hint="Included in the ZIP" />
          </div>
          <Button disabled={busy} onClick={() => void download("zip")}><Download />Pattern package (.zip)</Button>
          {busy && (step || seoStatus) ? (
            <div className="grid gap-1 text-sm" role="status" aria-live="polite">
              {step ? <span className="flex items-center gap-2 font-semibold text-primary"><Spinner size={16} className="animate-spin" />{step}…</span> : null}
              {seoStatus ? <span className="flex items-center gap-2 text-muted-foreground">{seoStatus === "Etsy SEO ready" ? null : <Spinner size={16} className="animate-spin" />}{seoStatus}</span> : null}
            </div>
          ) : done ? <Hint>{done}</Hint> : null}
          <Hint>ZIP exports name the artwork before creating PDFs, listing files and SEO. Your own title is kept.</Hint>
        </ToolPanel>
        {heroPreview.length ? (
          <ToolDisclosure open title="Hero photo previews & downloads">
              <div className="grid grid-cols-2 items-start gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- a canvas data URL, not an optimisable asset */}
                <img src={heroPreview[0]} alt="Hero cover preview (4:5)" className="w-full rounded-control border border-border" />
                {/* eslint-disable-next-line @next/next/no-img-element -- a canvas data URL, not an optimisable asset */}
                <img src={heroPreview[1]} alt="Plain square photo preview (1:1)" className="w-full rounded-control border border-border" />
              </div>
              <Button variant="outline" disabled={busy} onClick={() => void download("hero")}><Download />Hero cover 4:5 (.jpg)</Button>
              <Button variant="outline" disabled={busy} onClick={() => void download("heroSquare")}><Download />Square photo 1:1 (.jpg)</Button>
              <Button variant="ghost" size="sm" onClick={() => setHero(null)}>Remove photo</Button>
              <Hint>Both added to the zip: the 4:5 cover as photo 00 (Etsy slot 1), then the plain 1:1.</Hint>
          </ToolDisclosure>
        ) : null}
        <ToolDisclosure title="Pattern">
          <label className="grid gap-1 text-base">Recent drafts
            <Select value={drafts.some(d => d.id === draftId.current) ? draftId.current : ""} onFocus={() => setDrafts(listDrafts())} onPointerDown={() => setDrafts(listDrafts())} onChange={e => e.target.value && openDraft(e.target.value)}>
              {drafts.some(d => d.id === draftId.current) ? null : <option value="">This pattern (not saved yet)</option>}
              {drafts.map(d => <option key={d.id} value={d.id}>{d.title} · {d.width}×{d.height} · {new Date(d.savedAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</option>)}
            </Select>
          </label>
          <Hint>Every pattern autosaves on its own, so several tabs can each work on a different one. Open a draft in one tab at a time.</Hint>
          <label className="grid gap-1 text-base">Title<Input value={pattern.title} maxLength={120} onChange={e => setPattern({ ...pattern, title: e.target.value, titleSource: "manual" })} /></label>
          <Hint>ZIP exports name the design from the artwork and use that name in the files, PDFs and SEO. Enter your own title here to keep it.</Hint>
          <label className="grid gap-1 text-base">Designer&apos;s note<textarea value={pattern.notes} maxLength={600} rows={3} onChange={e => setPattern({ ...pattern, notes: e.target.value })} className="rounded-control bg-panel p-2 text-base shadow-panel" /></label>
        </ToolDisclosure>
        <ToolDisclosure title="Bundle">
          {bundleItems.length ? (
            <div className="grid grid-cols-3 gap-2">
              {bundleItems.map((it, i) => (
                <div key={it.id} className="relative">
                  <button type="button" title={`Edit ${it.p.title}`} onClick={() => it.id !== draftId.current && openDraft(it.id)}
                    className={`grid w-full gap-1 rounded-control border p-1 text-left text-xs ${it.id === draftId.current ? "border-foreground ring-2 ring-foreground" : "border-border"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- a canvas data URL, not an optimisable asset */}
                    <img src={it.thumb} alt="" className="h-20 w-full object-contain [image-rendering:pixelated]" />
                    <span className="truncate">{i + 1}. {it.p.title}</span>
                  </button>
                  <button type="button" aria-label={`Remove ${it.p.title} from the bundle`} title="Remove from bundle" onClick={() => setBundle(bundle.filter(b => b !== it.id))}
                    className="absolute top-0.5 right-0.5 grid size-5 place-items-center rounded-full bg-foreground text-background"><Close size={12} /></button>
                </div>
              ))}
            </div>
          ) : null}
          <Button variant="outline" disabled={bundle.includes(draftId.current)} onClick={addToBundle}><Plus />{bundle.includes(draftId.current) ? "This pattern is in the bundle" : "Add this pattern"}</Button>
          <label className="grid gap-1 text-base">Bundle name<Input value={bundleName} maxLength={120} placeholder="e.g. Medieval Knights Wall Hangings" onChange={e => setBundleName(e.target.value)} /></label>
          <Button disabled={busy || bundleItems.length < 2} onClick={() => void downloadBundle()}><Download />Bundle zip ({bundleItems.length} patterns, one Etsy SEO)</Button>
          <Hint>Make a pattern, add it, then upload the next picture (each picture starts a new pattern) and add that too. Click a thumbnail to edit it. The zip puts every pattern in its own folder, plus listing mockups (your hero photo when uploaded) and one Etsy SEO.</Hint>
        </ToolDisclosure>

        <ToolDisclosure title="Summary">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-base tabular-nums">
            <dt className="text-muted-foreground">Chart</dt><dd>{pattern.width} × {pattern.height}</dd>
            <dt className="text-muted-foreground">Stitches</dt><dd>{s.stitches}</dd>
            <dt className="text-muted-foreground">Colour changes</dt><dd>{s.colourChanges}</dd>
            <dt className="text-muted-foreground">Stray stitches</dt><dd>{strays}</dd>
            <dt className="text-muted-foreground">Skill</dt><dd>{level.level}</dd>
            <dt className="text-muted-foreground">Foundation</dt><dd>ch {pattern.worked === "round" ? pattern.width : pattern.width + 1}</dd>
          </dl>
          {level.level !== "Beginner" ? <Hint>{level.text}. Not a beginner chart; Transform → Remove stray stitches simplifies it (Undo restores).</Hint> : null}
        </ToolDisclosure>

        <ToolDisclosure title="More downloads & settings">
          <label className="grid gap-1 text-base">Paper<Select value={paper} onChange={e => setPaper(e.target.value as "a4" | "letter")}><option value="a4">A4</option><option value="letter">US Letter</option></Select></label>
          <label className="grid gap-1 text-base">Shop name<Input value={shop} placeholder="Your branding (Settings)" maxLength={60} onChange={e => setShop(e.target.value)} /></label>
          {TAPESTRY_DOCS.map(d => <Button key={d.id} variant="outline" disabled={busy} onClick={() => void download(d.id)}><Download />{d.title}</Button>)}
          <Button variant="outline" disabled={busy} onClick={() => void download("png")}><Download />Numbered chart PNG</Button>
          <Button variant="outline" disabled={busy} onClick={() => void download("listing")}><Download />Listing images, video + Etsy SEO (.zip)</Button>
          <Button variant="outline" disabled={busy} onClick={() => void download("video")}><Download />Listing video 1:1 (.mp4)</Button>
          <Button variant="outline" onClick={() => void download("txt")}><Download />Written instructions (.txt)</Button>
          <Button variant="outline" onClick={() => void download("json")}><Download />Project file</Button>
          <Button variant="ghost" onClick={() => projectInput.current?.click()}><Upload />Open project file</Button>
          <input ref={projectInput} type="file" accept=".json,application/json" className="sr-only" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importProject(f); }} />
          <Hint>Saved automatically in this browser.</Hint>
        </ToolDisclosure>
      </ToolSidebar>
    </ToolLayout>
  );
}
