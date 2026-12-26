"use client";
import { choice } from "@/lib/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Eraser, External as ExternalLink, PatternGrid as Grid3x3, Hand, Pipette, Redo as Redo2, Refresh as RotateCcw, SelectArea as SquareDashedMousePointer } from "@/components/ui/icons";
import { Pencil, Spinner } from "@/components/ui/icons";
import { StitchCanvas, type Tool } from "@/components/stitch-canvas";
import { besideSelection, copyRect, flipClip, pasteClip, type Floating, type Rect } from "@/lib/selection";
import { Undo, Upload } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Input } from "@/components/ui/input";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { Slider } from "@/components/ui/slider";
import { Alert } from "@/components/ui/status-alert";
import { CanvasToolbar, Hint, ToolDisclosure, ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { SideHandles, sideColumns, sideProps, useSidePanels } from "@/components/ui/side-panels";
import { useCanvasKeys } from "@/components/use-canvas-keys";
import { downloadBlob, downloadFolder, loadImage, readFile } from "@/lib/image";
import { applyFiletOps, DEFAULT_THREAD_COLOUR, laceCell, blankFilet, chartGeometry, completePairs, convertToFilet, drawChart, filetComplexity, filetPresetConvert, FILET_PRESETS, getFiletPreset, presetHeight, type FiletPreset, drawLace, filetFilename, filetStats, MAX_SQUARES, parseFilet, stitchGuide, THREADS, threadPreset, usedStitches, writtenRows, type FiletOp, type FiletPattern, type Terms } from "@/lib/filet";
import { createFiletPdf } from "@/lib/filet-pdf";
import { filetFiles, filetPngSpec } from "@/lib/filet-files";
import { FILET_HERO_HEADING, FILET_LISTING, filetCleanPreview, filetListingName, renderFiletListing } from "@/lib/filet-listing";
import { renderTapestryHero, TAPESTRY_HERO_NAME, TAPESTRY_HERO_SQUARE_NAME, TAPESTRY_HERO_TALL_NAME, HERO_TALL } from "@/lib/tapestry-listing";
import { DEFAULT_FILET_KEYWORDS } from "@/lib/filet-seo";
import { needsName } from "@/lib/tapestry-seo";
import { seoText, type SeoResult } from "@/lib/seo";
import { createScrollVideo } from "@/lib/pattern-video";
import { brand, DEFAULT_BRAND, writesSeo } from "@/lib/brand";
import { browserChartPng, pngCell } from "@/lib/craft-chart-png";
import { productSlug } from "@/lib/craft-pdf";
import { FRAME_STYLES, type FrameStyle } from "@/lib/tapestry";
import type { Pattern, PixelBuffer } from "@/lib/types";
import { useSettingsHistory } from "@/hooks/use-settings-history";

// Filet crochet: image → open/filled mesh chart, hand-edit squares, see the crocheted lace, written row-by-row
// instructions, and a PDF. Its own file format (.filet.json) and browser autosave, separate from cross stitch.
const STORAGE_KEY = "sorastitch-filet";
const TOOLS = [
  { id: "pan", icon: Hand, label: "Move canvas", key: "Q", code: "KeyQ" },
  { id: "erase", icon: Eraser, label: "Erase (open mesh)", key: "W", code: "KeyW" },
  { id: "paint", icon: Pencil, label: "Paint", key: "E", code: "KeyE" },
  { id: "pick", icon: Pipette, label: "Pick stitch", key: "R", code: "KeyR" },
  { id: "select", icon: SquareDashedMousePointer, label: "Select, move, flip and copy", key: "T", code: "KeyT" },
] as const;
// Editor palette: index = filet cell value. Lacets and bars get tints on the edit canvas (their symbols show on Chart).
const STITCH_BRUSHES = [
  { name: "Space", hex: "#ffffff", hint: "open mesh" },
  { name: "Block", hex: "#1b1b19", hint: "solid block" },
  { name: "Lacet", hex: "#7fb0dd", hint: "ch 3, sc, ch 3 over 2 squares" },
  { name: "Bar", hex: "#e3a35a", hint: "ch 5 over 2 squares" },
];
type Conv = { width: number; threshold: number | null; invert: boolean; cleanup: boolean; crop: boolean; margins: boolean };
const message = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";

// A tiny chart of each border preset on an open panel (the same frame op as the real chart).
function FrameSwatch({ style }: { style: FrameStyle }) {
  return <canvas aria-hidden className="h-14 [image-rendering:pixelated]" ref={c => {
    if (!c) return;
    const p = applyFiletOps(blankFilet(30, 40), [{ op: "frame", style, width: 2 }]), ctx = c.getContext("2d")!;
    c.width = p.width; c.height = p.height;
    p.cells.forEach((v, i) => { ctx.fillStyle = v === 1 ? "#1b1b19" : "#ffffff"; ctx.fillRect(i % p.width, Math.floor(i / p.width), 1, 1); });
  }} />;
}
function pngOf(p: FiletPattern, view: "chart" | "lace", cell = view === "lace" ? laceCell(p) : 24) {
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d")!;
  const size = view === "lace" ? { width: p.width * cell + cell * 2, height: p.height * cell + cell * 2 } : chartGeometry(p, cell);
  canvas.width = size.width; canvas.height = size.height;
  if (view === "lace") drawLace(ctx, p, cell); else drawChart(ctx, p, cell);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("The image could not be made.")), "image/png"));
}

// The hero photo's three versions: 4:5 cover, plain 1:1, 3:4 cover.
const HERO_FILE = { hero: "cover", heroSquare: "square", heroTall: "cover-3x4" } as const;
const heroCanvas = (img: HTMLImageElement, size: number, kind: keyof typeof HERO_FILE, shop: string) => renderTapestryHero(null, img, size, kind === "heroSquare", shop, FILET_HERO_HEADING, kind === "heroTall" ? HERO_TALL : undefined);

export function FiletStudio() {
  const [pattern, setPatternState] = useState<FiletPattern>(() => blankFilet(40, 30));
  const [past, setPast] = useState<FiletPattern[]>([]), [future, setFuture] = useState<FiletPattern[]>([]);
  const [source, setSource] = useState<string | null>(null);
  const [pixels, setPixels] = useState<PixelBuffer | null>(null);
  const [conv, setConv] = useState<Conv>({ width: 60, threshold: null, invert: false, cleanup: true, crop: true, margins: true });
  const [autoThreshold, setAutoThreshold] = useState(128);
  const [threadId, setThreadId] = useState("10");
  useSettingsHistory(pattern, { conv, autoThreshold, threadId }, s => { setConv(s.conv); setAutoThreshold(s.autoThreshold); setThreadId(s.threadId); });
  const [blank, setBlank] = useState({ width: 40, height: 30 });
  const [border, setBorder] = useState({ frame: 1, margin: 1 }), [band, setBand] = useState(2);
  const [tool, setTool] = useState<Tool>("paint");
  const [brush, setBrush] = useState(1), [brushSize, setBrushSize] = useState(1), [grid, setGrid] = useState(true);
  const [selection, setSelection] = useState<Rect | null>(null), [floating, setFloating] = useState<Floating | null>(null);
  const [paper, setPaper] = useState<"letter" | "a4">("letter"), [shop, setShop] = useState("");
  const panels = useSidePanels("sora:panels:filet");
  const [error, setError] = useState(""), [done, setDone] = useState(""), [busy, setBusy] = useState(false), [step, setStep] = useState(""), [seoStatus, setSeoStatus] = useState("");
  // The seller's own photo of the finished piece: becomes the hero cover (photo 00) and the 1:1 square.
  const [hero, setHero] = useState<{ url: string; img: HTMLImageElement } | null>(null), [heroPreview, setHeroPreview] = useState<string[]>([]);
  const projectInput = useRef<HTMLInputElement>(null);

  // Restore the last chart from this browser (after hydration); every change is saved by setPattern.
  useEffect(() => {
    void Promise.resolve().then(() => { try { const saved = localStorage.getItem(STORAGE_KEY); if (saved) setPatternState(parseFilet(JSON.parse(saved))); } catch { /* a damaged save starts blank */ } });
  }, []);
  useEffect(() => { void Promise.resolve().then(() => setHeroPreview(hero ? (["hero", "heroSquare", "heroTall"] as const).map(k => heroCanvas(hero.img, 700, k, brand({ shopName: shop }).name).toDataURL("image/jpeg", 0.85)) : [])); }, [hero, shop]);
  function setPattern(next: FiletPattern) {
    setPatternState(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { setError("Not saved in this browser: storage is full. Download the project file to keep it."); }
  }

  function commit(next: FiletPattern, before = pattern) {
    setPast(list => [...list.slice(-49), before]); setFuture([]); setPattern(next);
  }
  const undo = () => { const prev = past[past.length - 1]; if (!prev) return; setPast(past.slice(0, -1)); setFuture([pattern, ...future]); setPattern(prev); };
  const redo = () => { const [next, ...rest] = future; if (!next) return; setFuture(rest); setPast([...past, pattern]); setPattern(next); };
  const op = (...ops: FiletOp[]) => { try { commit(applyFiletOps(pattern, ops)); } catch (e) { setError(message(e)); } };

  // A new picture or conversion setting re-converts; the previous chart stays one undo away.
  function reconvert(px: PixelBuffer, c: Conv, base: FiletPattern) {
    // A format fits the whole picture into its shape (rows from the gauge); otherwise the picture's own proportions.
    const pr = getFiletPreset(base.preset), fit = pr ? { ...filetPresetConvert(pr, base.gauge, c.margins), width: c.width, height: presetHeight(c.width, pr.ratio, base.gauge) } : {};
    const { threshold, ...next } = convertToFilet(px, { ...c, ...fit, threshold: c.threshold ?? undefined }, base);
    setAutoThreshold(threshold); commit(next);
  }
  function applyPreset(pr: FiletPreset | null) {
    const c = { ...conv, width: pr?.width ?? conv.width, margins: true }, base: FiletPattern = { ...pattern };
    if (pr) base.preset = pr.id; else delete base.preset;
    setConv(c);
    if (pixels) return reconvert(pixels, c, base);
    if (pr) commit({ ...blankFilet(pr.width, presetHeight(pr.width, pr.ratio, pattern.gauge), pattern.title, pattern.gauge), terms: pattern.terms, colour: pattern.colour, preset: pr.id });
    else setPattern(base);
  }
  const changeConv = (c: Conv) => { setConv(c); if (pixels) reconvert(pixels, c, pattern); };
  const changeGauge = (gauge: FiletPattern["gauge"]) => { if (pixels) reconvert(pixels, conv, { ...pattern, gauge }); else setPattern({ ...pattern, gauge }); };

  async function pick(file: File) {
    setError("");
    try {
      const url = await readFile(file), px = await loadImage(url);
      setSource(url); setPixels(px);
      reconvert(px, conv, { ...pattern, title: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || pattern.title });
    } catch (e) { setError(message(e)); }
  }
  function setGauge(id: string) {
    setThreadId(id);
    if (id !== "custom") changeGauge(threadPreset(id));
  }

  // The filet chart in the editor canvas's shape (one "thread" per stitch kind).
  const editorPattern = useMemo<Pattern>(() => ({ version: 1, title: pattern.title, width: pattern.width, height: pattern.height, cells: pattern.cells,
    palette: STITCH_BRUSHES.map(b => ({ code: b.name, name: b.name, hex: b.hex, rgb: [1, 3, 5].map(k => parseInt(b.hex.slice(k, k + 2), 16)) as [number, number, number] })), fabricCount: 14, strands: 2, notes: "", testStitched: false }), [pattern]);
  // Canvas edits: erased squares open, a single lacet/bar square takes its partner, broken pairs become spaces.
  const commitCells = (cells: number[]) => { try { commit({ ...pattern, cells: completePairs(pattern.cells, cells, pattern.width) }); } catch (e) { setError(message(e)); } };
  function flip(axis: "horizontal" | "vertical") {
    if (floating) { setFloating({ ...floating, clip: flipClip(floating.clip, axis) }); return; }
    if (!selection) return;
    setFloating({ clip: flipClip(copyRect(pattern.cells, pattern.width, selection), axis), ...besideSelection(selection, axis, pattern.width, pattern.height) });
  }
  function pasteFloating() {
    if (!floating) return;
    const { clip, left, top } = floating;
    commitCells(pasteClip(pattern.cells, pattern.width, pattern.height, clip, left, top, floating.overlay));
    setFloating(null);
    const x = Math.max(0, left), y = Math.max(0, top);
    setSelection({ x, y, w: Math.max(1, Math.min(left + clip.w, pattern.width) - x), h: Math.max(1, Math.min(top + clip.h, pattern.height) - y) });
  }
  useCanvasKeys({ tools: TOOLS, tool, setTool, setGrid, undo, redo, pattern, selection, setSelection, floating, setFloating, pasteFloating });

  // Everything for the listing, as on the Tapestry page: buyer files, hero photos, listing photos, 1:1 video, Etsy SEO.
  type Kind = "zip" | "listing" | "video" | "clean" | "hero" | "heroSquare" | "heroTall" | "pdf" | "png" | "chart" | "lace" | "txt" | "json";
  async function download(kind: Kind) {
    setError(""); setDone(""); setBusy(true);
    // Lets React paint the step before the next synchronous render (PDFs, photos) blocks the page.
    const progress = (m: string) => { setStep(m); return new Promise(r => setTimeout(r, 0)); };
    try {
      // An uploaded file's name ("IMG_2041", "fe2b21cb…") is no product name: name the design first, so every file,
      // the PDFs, the zip and the SEO carry it. A real title is kept.
      let p = pattern;
      if (kind !== "json" && kind !== "clean" && (!p.title.trim() || needsName(p.title))) {
        await progress("Naming the design");
        p = { ...p, title: await designName(p) }; setPattern(p);
      }
      const slug = productSlug(p.title, "filet-crochet"), name = filetFilename(p.title), shopName = brand({ shopName: shop }).name;
      if (kind === "zip") {
        const seo = withSeo(shopName) ? listingSeo(p, shopName) : null;
        await progress("Preparing the A4 + Letter PDFs, numbered chart and crocheted look");
        // The buyer deliverables in their own folder; listing photos, video and SEO stay in the main folder.
        const files = (await filetFiles(p, browserChartPng, shopName, lacePng)).map(f => ({ ...f, name: `${slug}-order-download/${f.name}` }));
        files.push(...await listingPhotos(p, shopName, progress));
        if (seo) { await progress("Waiting for Etsy SEO"); files.push({ name: `${slug}-etsy-seo.txt`, data: new TextEncoder().encode(seoText(await seo)) }); }
        await progress("Saving files");
        await downloadFolder(files, `${slug}-filet-pattern`);
        setDone(`All files ready: A4 + Letter PDFs, numbered chart and crocheted look in ${slug}-order-download; ${FILET_LISTING.length + (hero ? 3 : 0)} listing photos, the 1:1 video${seo ? " and the Etsy SEO text" : ""} in the main folder.`);
      } else if (kind === "listing") {
        const seo = withSeo(shopName) ? listingSeo(p, shopName) : null, files = await listingPhotos(p, shopName, progress);
        if (seo) { await progress("Waiting for Etsy SEO"); files.push({ name: `${slug}-etsy-seo.txt`, data: new TextEncoder().encode(seoText(await seo)) }); }
        await downloadFolder(files, `${slug}-listing`);
        setDone(`Listing files ready: ${FILET_LISTING.length + (hero ? 3 : 0)} photos, the 1:1 video${seo ? " and the Etsy SEO text" : ""}.`);
      }
      else if (kind === "video") { const v = await listingVideo(p, shopName, progress); downloadBlob(v.blob, `${slug}-video.${v.extension}`); setDone("Listing video ready (1:1)."); }
      else if (kind === "clean") downloadBlob(await canvasBlob(filetCleanPreview(p), "image/png"), `${slug}-preview.png`);
      else if (kind === "hero" || kind === "heroSquare" || kind === "heroTall") { if (hero) downloadBlob(await canvasBlob(heroCanvas(hero.img, 2000, kind, shopName), "image/jpeg"), `${slug}-hero-${HERO_FILE[kind]}.jpg`); }
      else if (kind === "pdf") downloadBlob(createFiletPdf(p, { paper, shop: shopName }).output("blob"), `${slug}-filet-${paper}.pdf`);
      else if (kind === "png") downloadBlob(new Blob([(await browserChartPng(filetPngSpec(p), pngCell(p.width, p.height))) as BlobPart], { type: "image/png" }), `${slug}-filet-numbered-chart.png`);
      else if (kind === "chart" || kind === "lace") downloadBlob(await pngOf(p, kind), `${name}-${kind}.png`);
      else if (kind === "txt") downloadBlob(new Blob([[p.title, "", ...stitchGuide(p.terms, usedStitches(p)).map(g => `${g.title}: ${g.text}`), "", ...writtenRows(p)].join("\n")], { type: "text/plain" }), `${name}.txt`);
      else downloadBlob(new Blob([JSON.stringify(p)], { type: "application/json" }), `${name}.filet.json`);
    } catch (e) { setError(message(e)); } finally { setBusy(false); setStep(""); setSeoStatus(""); }
  }
  const lacePng = async (p: FiletPattern) => new Uint8Array(await (await pngOf(p, "lace")).arrayBuffer());
  async function designName(p: FiletPattern) {
    const image = filetCleanPreview(p, 512).toDataURL("image/png");
    const response = await fetch("/api/pattern-name", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image }) });
    const data = await response.json().catch(() => null);
    // Fable & Row works without an AI key: a real title of its own is kept, else ask for one.
    if ((!response.ok || !data?.name) && !writesSeo(shop)) {
      if (p.title.trim() && !needsName(p.title)) return p.title;
      throw new Error("Type a title under Pattern, then try again.");
    }
    if (!response.ok || !data?.name || needsName(String(data.name))) throw new Error(`Could not name the design (${data?.error || "try again"}). Type a title under Pattern instead.`);
    return String(data.name).replace(/\s+/g, " ").trim().slice(0, 120);
  }
  async function pickHero(file: File) {
    try { const url = await readFile(file), img = new Image(); img.src = url; await img.decode(); setHero({ url, img }); }
    catch (e) { setError(`Could not open the photo: ${message(e)}`); }
  }
  async function listingPhotos(p: FiletPattern, shopName: string, progress: (m: string) => Promise<unknown>) {
    const files: { name: string; data: Uint8Array }[] = [], jpg = async (c: HTMLCanvasElement) => new Uint8Array(await (await canvasBlob(c, "image/jpeg")).arrayBuffer());
    if (hero) {
      await progress("Creating hero cover from your photo");
      for (const [kind, name] of [["hero", TAPESTRY_HERO_NAME], ["heroSquare", TAPESTRY_HERO_SQUARE_NAME], ["heroTall", TAPESTRY_HERO_TALL_NAME]] as const)
        files.push({ name: `${name}.jpg`, data: await jpg(heroCanvas(hero.img, 2000, kind, shopName)) });
    }
    for (let i = 0; i < FILET_LISTING.length; i++) {
      await progress(`Creating listing photo ${i + 1} of ${FILET_LISTING.length}: ${FILET_LISTING[i].label}`);
      files.push({ name: `${filetListingName(i)}.jpg`, data: await jpg(renderFiletListing(p, FILET_LISTING[i].id, 2000, shopName)) });
    }
    // The 1:1 video last, numbered after the photos (Etsy's video slot).
    const video = await listingVideo(p, shopName, progress);
    files.push({ name: `${String(FILET_LISTING.length + 1).padStart(2, "0")}-video.${video.extension}`, data: new Uint8Array(await video.blob.arrayBuffer()) });
    const slug = productSlug(p.title, "filet-crochet");
    return files.map(f => ({ ...f, name: `${slug}-${f.name}` }));
  }
  // 1:1 listing video: the finished piece (your hero photo when uploaded, else the clean preview), then the PDF scrolling.
  function listingVideo(p: FiletPattern, shopName: string, progress: (m: string) => Promise<unknown>) {
    const makePreview = () => {
      if (!hero) return filetCleanPreview(p, 1600);
      const c = document.createElement("canvas"); c.width = hero.img.naturalWidth; c.height = hero.img.naturalHeight; c.getContext("2d")!.drawImage(hero.img, 0, 0); return c;
    };
    return createScrollVideo(new Uint8Array(createFiletPdf(p, { paper, shop: shopName }).output("arraybuffer")), makePreview, shopName, m => void progress(`Video: ${m.replace(/…$/, "")}`));
  }
  // Etsy SEO, started first so it runs while the files render; retried, and no zip is made without it.
  function listingSeo(p: FiletPattern, shopName: string) {
    const seo = (async () => {
      for (let attempt = 1; ; attempt++) {
        setSeoStatus(attempt === 1 ? "Writing Etsy SEO: title, description and 13 tags" : `Etsy SEO: retrying (attempt ${attempt} of 3)`);
        try {
          const form = new FormData();
          form.append("craft", "filet"); form.append("filet", JSON.stringify(p)); form.append("title", p.title);
          form.append("keywords", JSON.stringify(DEFAULT_FILET_KEYWORDS)); form.append("shop", shopName);
          const response = await fetch("/api/seo", { method: "POST", body: form }), data = await response.json().catch(() => null);
          if (!response.ok || !data?.title) throw new Error(data?.error || "SEO generation failed. Please retry.");
          setSeoStatus("Etsy SEO ready"); return data as SeoResult;
        } catch (e) { if (attempt >= 3) { setSeoStatus(""); throw new Error(`Etsy SEO could not be written, so nothing was saved: ${message(e)}`); } }
      }
    })();
    seo.catch(() => {}); // awaited by the caller; avoids an unhandled rejection meanwhile
    return seo;
  }
  // Etsy SEO is SoraStitch's only for now; other shops (Fable & Row) skip it.
  const withSeo = (shopName: string) => shopName === DEFAULT_BRAND.name;
  const canvasBlob = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((ok, fail) => c.toBlob(b => (b ? ok(b) : fail(new Error("Could not make the image."))), type, 0.9));
  async function importProject(file: File) {
    try { commit(parseFilet(JSON.parse(await file.text()))); setPixels(null); setSource(null); } catch (e) { setError(`Could not open the project: ${message(e)}`); }
  }
  function resetEditor() {
    if (busy || !window.confirm("Reset the editor? This clears the picture, chart and hero photo. Download the project file first to keep this chart.")) return;
    setPast([]); setFuture([]); setPattern(blankFilet(40, 30)); setSource(null); setPixels(null); setHero(null); setSelection(null); setFloating(null); setDone(""); setError("");
  }

  const s = filetStats(pattern);
  return (
    <ToolLayout columns="three" fill className={sideColumns(panels)}>
      <ToolSidebar {...sideProps(panels, "left")}>
        <ToolPanel title="Picture" meta={<div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => window.open(location.href, "_blank", "noopener")} aria-label="Open in new tab"><ExternalLink />New tab</Button><Button variant="ghost" size="sm" disabled={busy} onClick={resetEditor} aria-label="Reset editor"><RotateCcw />Reset</Button></div>}>
          <ImageDropzone square id="filet-image" image={source} label="Upload a picture" replaceLabel="Replace picture" onFile={f => void pick(f)} hint="Bold silhouettes and lettering work best" />
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Project format">
            {FILET_PRESETS.map(f => (
              <button key={f.id} type="button" role="radio" aria-checked={pattern.preset === f.id} title={f.blurb} onClick={() => applyPreset(f)}
                className={`grid min-h-11 content-center gap-1 rounded-control border p-2 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${choice(pattern.preset === f.id)}`}>
                <span className="text-base font-medium">{f.label} · {f.ratio.width}:{f.ratio.height}</span>
                <span className="text-base text-muted-foreground tabular-nums">{f.width} meshes wide</span>
              </button>
            ))}
          </div>
          {pattern.preset ? <Button variant="ghost" size="sm" onClick={() => applyPreset(null)}>Custom shape (picture&apos;s own proportions)</Button> : null}
          <fieldset disabled={!pixels} className="grid min-w-0 gap-3" aria-label="Picture conversion settings">
            <label className="grid gap-1 text-base">Width in squares: {conv.width}<Slider disabled={!pixels} min={10} max={250} value={conv.width} onValueChange={v => setConv({ ...conv, width: v as number })} onValueCommitted={v => changeConv({ ...conv, width: v as number })} /></label>
            <label className="grid gap-1 text-base">Darkness cut-off: {conv.threshold ?? `${autoThreshold} (auto)`}<Slider disabled={!pixels} min={10} max={245} value={conv.threshold ?? autoThreshold} onValueChange={v => setConv({ ...conv, threshold: v as number })} onValueCommitted={v => changeConv({ ...conv, threshold: v as number })} /></label>
            {conv.threshold !== null ? <Button variant="ghost" size="sm" onClick={() => changeConv({ ...conv, threshold: null })}>Use automatic cut-off</Button> : null}
            <label className="flex items-center gap-2 text-base"><Checkbox disabled={!pixels} checked={conv.invert} onCheckedChange={v => changeConv({ ...conv, invert: v === true })} />Invert (light areas filled)</label>
            <label className="flex items-center gap-2 text-base"><Checkbox disabled={!pixels} checked={conv.cleanup} onCheckedChange={v => changeConv({ ...conv, cleanup: v === true })} />Remove lone squares</label>
            {pattern.preset
              ? <label className="flex items-center gap-2 text-base"><Checkbox disabled={!pixels} checked={conv.margins} onCheckedChange={v => changeConv({ ...conv, margins: v === true })} />Fit design within margins ({Math.round((getFiletPreset(pattern.preset)?.margin ?? 0) * 100)}%)</label>
              : <label className="flex items-center gap-2 text-base"><Checkbox disabled={!pixels} checked={conv.crop} onCheckedChange={v => changeConv({ ...conv, crop: v === true })} />Crop to the design</label>}
          </fieldset>
          <Hint>{pixels ? "Dark areas become blocks, light and transparent areas open mesh. Changing a setting re-converts; Undo brings back your edits." : "Upload a picture to adjust width, cut-off, invert and margins."}</Hint>
        </ToolPanel>
        <ToolPanel title="Border" meta={pattern.frame ? FRAME_STYLES.find(f => f.id === pattern.frame?.style)?.label : "None"}>
          <label className="grid gap-1 text-base">Band width (squares)<Input type="number" min={1} max={20} value={band} onChange={e => setBand(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} /></label>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Border style">
            {FRAME_STYLES.map(f => (
              <button key={f.id} type="button" title={f.blurb} aria-pressed={pattern.frame?.style === f.id} onClick={() => op({ op: "frame", style: f.id, width: band })}
                className={`grid justify-items-center gap-1 rounded-control border p-1.5 text-center text-sm ${choice(pattern.frame?.style === f.id)}`}>
                <FrameSwatch style={f.id} />{f.label}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" disabled={!pattern.frame} onClick={() => op({ op: "unframe" })}>Remove border</Button>
          <Hint>Solid blocks; the chart grows by the border so the design is never cut, and corner trims only fill open mesh. Pick another style to swap it.</Hint>
        </ToolPanel>
        <ToolDisclosure title="More picture settings">
          <span className="text-base font-medium">Plain border rings</span>
          <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <label className="grid gap-1 text-base">Open rows<Input type="number" min={0} max={10} value={border.margin} onChange={e => setBorder({ ...border, margin: Number(e.target.value) })} /></label>
            <label className="grid gap-1 text-base">Solid rows<Input type="number" min={0} max={10} value={border.frame} onChange={e => setBorder({ ...border, frame: Number(e.target.value) })} /></label>
            <Button variant="outline" onClick={() => op({ op: "border", ...border })}>Add</Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => op({ op: "trim" })}>Trim open edges</Button>
          <span className="text-base font-medium">Blank chart</span>
          <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <label className="grid gap-1 text-base">Width<Input type="number" min={5} max={MAX_SQUARES} value={blank.width} onChange={e => setBlank({ ...blank, width: Number(e.target.value) })} /></label>
            <label className="grid gap-1 text-base">Rows<Input type="number" min={5} max={MAX_SQUARES} value={blank.height} onChange={e => setBlank({ ...blank, height: Number(e.target.value) })} /></label>
            <Button variant="outline" onClick={() => { setPixels(null); setSource(null); commit({ ...blankFilet(blank.width, blank.height, pattern.title, pattern.gauge), terms: pattern.terms, colour: pattern.colour }); }}>Blank</Button>
          </div>
        </ToolDisclosure>
        <ToolDisclosure title="Thread & gauge">
          <Select value={threadId} onChange={e => setGauge(e.target.value)}>
            {THREADS.map(t => <option key={t.id} value={t.id}>{t.thread} · {t.squaresPerInch} sq/in</option>)}
            <option value="custom">Custom gauge</option>
          </Select>
          {threadId === "custom" ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="grid gap-1 text-base">Squares / inch<Input type="number" step={0.1} min={0.5} max={12} value={pattern.gauge.squaresPerInch} onChange={e => changeGauge({ ...pattern.gauge, squaresPerInch: Math.max(0.5, Number(e.target.value) || 1) })} /></label>
              <label className="grid gap-1 text-base">Rows / inch<Input type="number" step={0.1} min={0.5} max={12} value={pattern.gauge.rowsPerInch} onChange={e => changeGauge({ ...pattern.gauge, rowsPerInch: Math.max(0.5, Number(e.target.value) || 1) })} /></label>
              <label className="col-span-2 grid gap-1 text-base">Thread<Input value={pattern.gauge.thread} onChange={e => setPattern({ ...pattern, gauge: { ...pattern.gauge, thread: e.target.value } })} /></label>
              <label className="col-span-2 grid gap-1 text-base">Hook<Input value={pattern.gauge.hook} onChange={e => setPattern({ ...pattern, gauge: { ...pattern.gauge, hook: e.target.value } })} /></label>
            </div>
          ) : <Hint>Hook {pattern.gauge.hook}.</Hint>}
          <Hint>Finished about {s.inches.width.toFixed(1)}&quot; × {s.inches.height.toFixed(1)}&quot; ({s.cm.width.toFixed(0)} × {s.cm.height.toFixed(0)} cm).</Hint>
        </ToolDisclosure>
      </ToolSidebar>

      <ToolWorkspace canvas>
        <SideHandles panels={panels} />
        <CanvasToolbar>
          <div className="flex items-center gap-1" aria-label="Editing tools">
            {TOOLS.map(t => <Button key={t.id} size="icon" variant={tool === t.id ? "secondary" : "ghost"} aria-label={t.label} title={`${t.label} (${t.key})`} aria-keyshortcuts={t.key} aria-pressed={tool === t.id} onClick={() => setTool(t.id)}><t.icon /></Button>)}
            <Button size="icon" variant={grid ? "secondary" : "ghost"} aria-label="Grid lines" title="Grid lines on/off (G)" aria-keyshortcuts="G" aria-pressed={grid} onClick={() => setGrid(g => !g)}><Grid3x3 /></Button>
            {tool === "paint" || tool === "erase" ? (
              <Select width="auto" size="sm" aria-label="Brush size" title="Brush size" value={brushSize} onChange={e => setBrushSize(Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}×{n}</option>)}
              </Select>
            ) : null}
          </div>
          <span className="mx-1.5 block h-5 w-px shrink-0 bg-border" />
          <Button size="icon" variant="ghost" aria-label="Undo" title="Undo (Ctrl / Cmd Z)" disabled={!past.length} onClick={undo}><Undo /></Button>
          <Button size="icon" variant="ghost" aria-label="Redo" title="Redo" disabled={!future.length} onClick={redo}><Redo2 /></Button>
        </CanvasToolbar>
        {error ? <Alert variant="error" onDismiss={() => setError("")}>{error}</Alert> : null}
        <div className="flex min-h-0 flex-1 flex-col">
          <StitchCanvas pattern={editorPattern} mode="blocks" grid={grid} background="white" tool={tool} color={brush} brush={brushSize}
            fitKey={`${pattern.width}x${pattern.height}`} onCommit={commitCells} onPick={c => { setBrush(c); setTool("paint"); }}
            selection={selection} onSelect={setSelection} floating={floating} onFloatingChange={setFloating} onFlip={flip} onPasteFloating={pasteFloating} />
        </div>
      </ToolWorkspace>

      <ToolSidebar {...sideProps(panels, "right")}>
        <ToolPanel title="Stitches">
          <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Brush stitch">
            {STITCH_BRUSHES.map((b, i) => (
              <button key={b.name} type="button" role="radio" aria-checked={brush === i} title={`${b.name}: ${b.hint}`} onClick={() => { setBrush(i); if (tool !== "paint") setTool("paint"); }}
                className={`flex h-8 items-center gap-1.5 rounded-control border px-2.5 text-sm ${choice(brush === i)}`}>
                <span className="size-3.5 rounded-sm border" style={{ background: b.hex }} />{b.name}
              </button>
            ))}
          </div>
          <Select aria-label="Transform" value="" onChange={e => { const v = e.target.value; e.target.value = ""; if (v === "invert") op({ op: "invert" }); else if (v === "cleanup") op({ op: "cleanup" }); else if (v.startsWith("flip-")) op({ op: "flip", axis: v.slice(5) as "horizontal" | "vertical" }); else if (v) op({ op: "mirror", direction: v as "left-to-right" }); }}>
            <option value="">Transform…</option><option value="invert">Invert all</option><option value="cleanup">Remove lone squares</option>
            <option value="flip-horizontal">Flip left ↔ right</option><option value="flip-vertical">Flip top ↕ bottom</option>
            <option value="left-to-right">Mirror left half → right</option><option value="right-to-left">Mirror right half → left</option>
            <option value="top-to-bottom">Mirror top half → bottom</option><option value="bottom-to-top">Mirror bottom half → top</option>
          </Select>
        </ToolPanel>
        <ToolPanel title="Preview & package">
          <Button variant="outline" disabled={busy} onClick={() => void download("clean")}><Download />Clean preview PNG</Button>
          <div className="grid gap-2">
            <span className="text-base font-medium">Hero mockup photo</span>
            <ImageDropzone compact id="filet-hero" image={hero?.url ?? null} label="Upload hero photo" replaceLabel="Replace hero photo" onFile={f => void pickHero(f)} hint="Included in the package" />
          </div>
          <Button disabled={busy} onClick={() => void download("zip")}><Download />Pattern package</Button>
          {busy && (step || seoStatus) ? (
            <div className="grid gap-1 text-sm" role="status" aria-live="polite">
              {step ? <span className="flex items-center gap-2 font-semibold text-primary"><Spinner size={16} className="animate-spin" />{step}…</span> : null}
              {seoStatus ? <span className="flex items-center gap-2 text-muted-foreground">{seoStatus === "Etsy SEO ready" ? null : <Spinner size={16} className="animate-spin" />}{seoStatus}</span> : null}
            </div>
          ) : done ? <Hint>{done}</Hint> : null}
          <Hint>Buyer files (A4 + Letter PDFs, numbered chart, crocheted look) in an order-download folder, plus hero, listing photos, 1:1 video and Etsy SEO. Uploaded file names are replaced with a design name; your own title is kept.</Hint>
        </ToolPanel>
        {heroPreview.length ? (
          <ToolDisclosure open title="Hero photo previews & downloads">
            <div className="grid grid-cols-2 items-start gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- a canvas data URL, not an optimisable asset */}
              <img src={heroPreview[0]} alt="Hero cover preview (4:5)" className="w-full rounded-control border border-border" />
              {/* eslint-disable-next-line @next/next/no-img-element -- a canvas data URL, not an optimisable asset */}
              <img src={heroPreview[1]} alt="Plain square photo preview (1:1)" className="w-full rounded-control border border-border" />
              {/* eslint-disable-next-line @next/next/no-img-element -- a canvas data URL, not an optimisable asset */}
              <img src={heroPreview[2]} alt="Hero cover preview (3:4)" className="w-full rounded-control border border-border" />
            </div>
            <Button variant="outline" disabled={busy} onClick={() => void download("hero")}><Download />Hero cover 4:5 (.jpg)</Button>
            <Button variant="outline" disabled={busy} onClick={() => void download("heroTall")}><Download />Hero cover 3:4 (.jpg)</Button>
            <Button variant="outline" disabled={busy} onClick={() => void download("heroSquare")}><Download />Square photo 1:1 (.jpg)</Button>
            <Button variant="ghost" size="sm" onClick={() => setHero(null)}>Remove photo</Button>
            <Hint>All added to the package: the 4:5 cover as photo 00 (Etsy slot 1), the plain 1:1, then the 3:4 cover.</Hint>
          </ToolDisclosure>
        ) : null}
        <ToolDisclosure title="Pattern">
          <label className="grid gap-1 text-base">Title<Input value={pattern.title} maxLength={120} onChange={e => setPattern({ ...pattern, title: e.target.value })} /></label>
          <label className="grid gap-1 text-base">Crochet terms<Select value={pattern.terms} onChange={e => setPattern({ ...pattern, terms: e.target.value as Terms })}><option value="US">US (dc)</option><option value="UK">UK (tr)</option></Select></label>
          <div className="flex items-center justify-between gap-2 text-base">
            <label htmlFor="filet-thread-colour">Thread colour (crocheted look)</label>
            <div className="flex items-center gap-1">
              {pattern.colour !== DEFAULT_THREAD_COLOUR ? <Button variant="ghost" size="sm" onClick={() => setPattern({ ...pattern, colour: DEFAULT_THREAD_COLOUR })}>Default</Button> : null}
              <input id="filet-thread-colour" type="color" value={pattern.colour} onChange={e => setPattern({ ...pattern, colour: e.target.value })} className="h-8 w-12 cursor-pointer rounded" />
            </div>
          </div>
          <label className="grid gap-1 text-base">Notes on the cover<textarea value={pattern.notes} maxLength={600} rows={3} onChange={e => setPattern({ ...pattern, notes: e.target.value })} className="rounded-control bg-panel p-2 text-base shadow-panel" /></label>
        </ToolDisclosure>
        <ToolDisclosure title="Summary">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-base tabular-nums">
            <dt className="text-muted-foreground">Chart</dt><dd>{pattern.width} × {pattern.height}</dd>
            <dt className="text-muted-foreground">Blocks</dt><dd>{s.blocks}</dd>
            <dt className="text-muted-foreground">Spaces</dt><dd>{s.spaces}</dd>
            <dt className="text-muted-foreground">Lacets</dt><dd>{s.lacets}</dd>
            <dt className="text-muted-foreground">Bars</dt><dd>{s.bars}</dd>
            <dt className="text-muted-foreground">Skill level</dt><dd>{filetComplexity(pattern).level}</dd>
            <dt className="text-muted-foreground">Foundation</dt><dd>ch {s.foundationChain}</dd>
            <dt className="text-muted-foreground">Thread</dt><dd>~{s.thread.yards} yd{s.thread.balls ? ` (${s.thread.balls} ball${s.thread.balls > 1 ? "s" : ""})` : ""}</dd>
          </dl>
        </ToolDisclosure>
        <ToolDisclosure title="More downloads & settings">
          <label className="grid gap-1 text-base">Paper<Select value={paper} onChange={e => setPaper(e.target.value as "letter" | "a4")}><option value="letter">US Letter</option><option value="a4">A4</option></Select></label>
          <label className="grid gap-1 text-base">Shop name<Input value={shop} placeholder="Your branding (Settings)" maxLength={60} onChange={e => setShop(e.target.value)} /></label>
          <Button variant="outline" disabled={busy} onClick={() => void download("pdf")}><Download />Pattern PDF ({paper === "a4" ? "A4" : "US Letter"})</Button>
          <Button variant="outline" disabled={busy} onClick={() => void download("png")}><Download />Numbered chart PNG</Button>
          <Button variant="outline" disabled={busy} onClick={() => void download("lace")}><Download />Crocheted-look PNG</Button>
          <Button variant="outline" disabled={busy} onClick={() => void download("listing")}><Download />Listing images, video + Etsy SEO</Button>
          <Button variant="outline" disabled={busy} onClick={() => void download("video")}><Download />Listing video 1:1</Button>
          <Button variant="outline" disabled={busy} onClick={() => void download("chart")}><Download />Chart PNG (plain)</Button>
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
