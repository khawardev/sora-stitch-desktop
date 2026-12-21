"use client";
import { Alert } from "@/components/ui/status-alert";
import { Disclosure } from "@/components/ui/disclosure";
import { ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { NavPdf as FileText } from "@/components/ui/icons";
import { ChevronLeft, ChevronRight, Close as X, Copy as CopyIcon, Download, Pencil, Refresh as RotateCcw, Sparkles, Spinner as LoaderCircle, Trash as Trash2 } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Input } from "@/components/ui/input";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { clamp01, DEFAULT_DESCRIPTION, DEFAULT_TITLE, frame, itemNumber, layerBox, listingCsv, listingText, parseKeywords, missingCopyFields, validRange, RATIOS, type Copy, type Fit, type Layer, type Range, type Ratio } from "@/lib/bulk-editor";
import { downloadBlob, jpegDataUrl, readFile } from "@/lib/image";
import { runPool } from "@/lib/run-pool";
import { zipFiles } from "@/lib/zip";
import { jsonBody } from "@/lib/api-client";

// Bulk image editor: upload many photos, frame them to one ratio, drag logos onto them (one shared layout, or a custom
// layout per image), write a title and description for each with AI, then download them numbered from any start index.
// Settings, logos and layouts are remembered in this browser; the photos stay until the page closes.
type AiStatus = "idle" | "queued" | "working" | "error";
type Item = { id: number; name: string; src: string; width: number; height: number; layers?: Layer[]; copy?: Copy; ai: AiStatus; error?: string };
type Logo = { id: string; name: string; src: string; aspect: number };
type Settings = { ratio: string; fit: Fit; format: "jpeg" | "png"; layers: Layer[]; logos: Logo[]; instructions: string; keywords: string; title: Range; description: Range; start: number; lastEnd: number };
const KEY = "sorastitch-bulk-editor-v1";
const DEFAULTS: Settings = { ratio: "original", fit: "cover", format: "jpeg", layers: [], logos: [], instructions: "", keywords: "", title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, start: 1, lastEnd: 0 };
const CONCURRENCY = 4;
const TYPES = ["image/png", "image/jpeg", "image/webp", "image/avif"];

const elements = new Map<string, Promise<HTMLImageElement>>();
function loadElement(src: string) {
  let element = elements.get(src);
  if (!element) {
    element = new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => reject(new Error("This image could not be opened.")); image.src = src; });
    elements.set(src, element);
    element.catch(() => elements.delete(src));
  }
  return element;
}
const ratioOf = (id: string): Ratio => RATIOS.find(r => r.id === id) ?? RATIOS[0];
const extension = (format: Settings["format"]) => (format === "png" ? "png" : "jpg");

// Draws the photo at its framed size with every logo on top, exactly as the preview shows it.
async function render(item: Item, layers: Layer[], s: Settings): Promise<Blob> {
  const image = await loadElement(item.src), f = frame(image.naturalWidth, image.naturalHeight, ratioOf(s.ratio), s.fit);
  const canvas = document.createElement("canvas");
  canvas.width = f.width; canvas.height = f.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser doesn't support the image editor.");
  context.imageSmoothingQuality = "high";
  if (s.format === "jpeg" || s.fit === "contain") { context.fillStyle = "#fff"; context.fillRect(0, 0, f.width, f.height); }
  context.drawImage(image, f.sx, f.sy, f.sw, f.sh, f.dx, f.dy, f.dw, f.dh);
  for (const layer of layers) {
    const logo = await loadElement(layer.src), box = layerBox(layer, f.width, f.height);
    context.globalAlpha = layer.opacity;
    context.drawImage(logo, box.x, box.y, box.w, box.h);
  }
  context.globalAlpha = 1;
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("The image could not be saved."))), s.format === "png" ? "image/png" : "image/jpeg", 0.92));
}

// The framed photo with its logos, as percentages so the same markup works as the editor stage and as a thumbnail.
function photoStyle(item: Item, s: Settings): { stage: { w: number; h: number }; photo: CSSProperties } {
  const f = frame(item.width, item.height, ratioOf(s.ratio), s.fit), k = f.dw / f.sw;
  return {
    stage: { w: f.width, h: f.height },
    photo: { left: `${((f.dx - f.sx * k) / f.width) * 100}%`, top: `${((f.dy - f.sy * k) / f.height) * 100}%`, width: `${((item.width * k) / f.width) * 100}%`, height: `${((item.height * k) / f.height) * 100}%` },
  };
}
const layerStyle = (layer: Layer): CSSProperties => ({ left: `${layer.x * 100}%`, top: `${layer.y * 100}%`, width: `${layer.w * 100}%`, opacity: layer.opacity });

function Thumb({ item, layers, settings }: { item: Item; layers: Layer[]; settings: Settings }) {
  const { stage, photo } = photoStyle(item, settings);
  return (
    <div className="grid size-[100px] place-items-center bg-muted">
      <div className="relative touch-none overflow-hidden bg-card select-none" style={{ aspectRatio: `${stage.w} / ${stage.h}`, width: `${Math.min(100, (100 * stage.w) / stage.h)}%` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.src} alt={item.name} className="pointer-events-none absolute max-w-none" style={photo} draggable={false} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {layers.map(layer => <img key={layer.id} src={layer.src} alt="" className="absolute -translate-x-1/2 -translate-y-1/2 [&_img]:pointer-events-none [&_img]:block [&_img]:h-auto [&_img]:w-full [&:is(img)]:pointer-events-none [&:is(img)]:block [&:is(img)]:h-auto" style={layerStyle(layer)} draggable={false} />)}
      </div>
    </div>
  );
}

export function BulkEditorStudio() {
  const [items, setItems] = useState<Item[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [restored, setRestored] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [layerId, setLayerId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [zipping, setZipping] = useState(false);
  const seq = useRef(0);
  const urls = useRef(new Set<string>());
  const abort = useRef(new AbortController());
  const stageRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLElement>(null);
  const drag = useRef<{ id: string; mode: "move" | "size"; dx: number; dy: number } | null>(null);

  useEffect(() => {
    const created = urls.current;
    abort.current = new AbortController();
    void (async () => {
      await null;
      try {
        const saved = JSON.parse(localStorage.getItem(KEY) || "null");
        if (saved && typeof saved === "object") setSettings({ ...DEFAULTS, ...saved });
      } catch { /* a broken draft should not block the page */ }
      setRestored(true);
    })();
    return () => { abort.current.abort(); created.forEach(url => URL.revokeObjectURL(url)); };
  }, []);
  useEffect(() => {
    if (!restored) return;
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* large logos may not fit; settings are a convenience */ }
  }, [restored, settings]);
  // Leaving the page would lose the photos and their written copy.
  useEffect(() => {
    if (!items.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [items.length]);

  const set = (next: Partial<Settings>) => setSettings(old => ({ ...old, ...next }));
  const patch = (id: number, next: Partial<Item>) => setItems(old => old.map(i => (i.id === id ? { ...i, ...next } : i)));
  const selected = items.find(i => i.id === selectedId) ?? items[0];
  const selectedIndex = selected ? items.indexOf(selected) : -1;
  const layersOf = (item: Item) => item.layers ?? settings.layers;
  const editing = selected ? layersOf(selected) : settings.layers;
  const layer = editing.find(l => l.id === layerId);
  const custom = Boolean(selected?.layers);
  const keywords = parseKeywords(settings.keywords);
  const generating = items.some(i => i.ai === "queued" || i.ai === "working");
  const missing = items.filter(i => missingCopyFields(i.copy).length > 0 && i.ai !== "queued" && i.ai !== "working");
  const n = (index: number) => itemNumber(settings.start, index);
  const fileName = (index: number) => `${n(index)}.${extension(settings.format)}`;

  // Edits go to the selected image's own layout when it has one, otherwise to the layout every image shares.
  function updateLayers(change: (layers: Layer[]) => Layer[]) {
    if (selected?.layers) patch(selected.id, { layers: change(selected.layers) });
    else setSettings(old => ({ ...old, layers: change(old.layers) }));
  }
  const updateLayer = (id: string, next: Partial<Layer>) => updateLayers(list => list.map(l => (l.id === id ? { ...l, ...next } : l)));
  function removeLayer(id: string) { updateLayers(list => list.filter(l => l.id !== id)); setLayerId(null); }
  function place(logo: Logo) {
    const id = crypto.randomUUID();
    updateLayers(list => [...list, { id, src: logo.src, name: logo.name, aspect: logo.aspect, x: 0.5, y: 0.5, w: 0.25, opacity: 1 }]);
    setLayerId(id);
  }

  async function addImages(files: File[]) {
    setError("");
    const added: Item[] = [], failed: string[] = [];
    for (const file of files) {
      if (!TYPES.includes(file.type) && !/\.avif$/i.test(file.name)) { failed.push(file.name); continue; }
      const src = URL.createObjectURL(file);
      try {
        const image = await loadElement(src);
        urls.current.add(src);
        added.push({ id: ++seq.current, name: file.name, src, width: image.naturalWidth, height: image.naturalHeight, ai: "idle" });
      } catch { URL.revokeObjectURL(src); failed.push(file.name); }
    }
    setItems(old => [...old, ...added]);
    if (failed.length) setError(`${failed.length} file${failed.length > 1 ? "s" : ""} could not be opened: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""}. Use PNG, JPG, WebP or AVIF.`);
  }
  async function addLogos(files: File[]) {
    setError("");
    const added: Logo[] = [];
    for (const file of files) {
      try {
        const src = await readFile(file), image = await loadElement(src);
        added.push({ id: crypto.randomUUID(), name: file.name, src, aspect: image.naturalHeight / image.naturalWidth });
      } catch (e) { setError(`${file.name}: ${e instanceof Error ? e.message : "could not be opened."}`); }
    }
    setSettings(old => ({ ...old, logos: [...old.logos, ...added] }));
    if (added.length === 1 && files.length === 1) place(added[0]);
  }
  function removeItem(item: Item) {
    URL.revokeObjectURL(item.src); urls.current.delete(item.src); elements.delete(item.src);
    setItems(old => old.filter(i => i.id !== item.id));
  }
  function clearAll() { items.forEach(removeItem); setSelectedId(null); setLayerId(null); }

  async function generate(list: Item[], overwrite = false) {
    if (!list.length || generating) return;
    if (!validRange(settings.title, 140) || !validRange(settings.description, 5000)) {
      setError("Choose valid character ranges: title 1–140, description 1–5000, with each minimum at or below its maximum.");
      return;
    }
    setError("");
    list.forEach(i => patch(i.id, { ai: "queued", error: undefined }));
    const { signal } = abort.current;
    await runPool(list.map(item => async () => {
      if (signal.aborted) return;
      try {
        patch(item.id, { ai: "working" });
        const fields = overwrite ? ["title", "description"] : missingCopyFields(item.copy);
        const image = await jpegDataUrl(item.src, 768);
        signal.throwIfAborted();
        const response = await fetch("/api/listing-copy", { method: "POST", headers: { "Content-Type": "application/json" }, signal, body: await jsonBody({ image, fields, name: item.name, instructions: settings.instructions, keywords, title: settings.title, description: settings.description }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || "Generation failed.");
        signal.throwIfAborted();
        const writeTitle = fields.includes("title"), writeDescription = fields.includes("description");
        setItems(old => old.map(i => (i.id === item.id ? { ...i, ai: "idle", copy: {
          title: writeTitle ? data.title : i.copy?.title ?? "",
          description: writeDescription ? data.description : i.copy?.description ?? "",
        } } : i)));
      } catch (e) {
        if (signal.aborted) return;
        patch(item.id, { ai: "error", error: e instanceof Error ? e.message : "Generation failed." });
      }
    }), CONCURRENCY);
  }
  function stop() {
    abort.current.abort();
    abort.current = new AbortController();
    setItems(old => old.map(i => (i.ai === "queued" || i.ai === "working" ? { ...i, ai: "idle" } : i)));
  }
  const editCopy = (item: Item, next: Partial<Copy>) => patch(item.id, { copy: { title: "", description: "", ...item.copy, ...next } });

  async function downloadAll() {
    if (!items.length) return;
    setZipping(true); setError("");
    try {
      const encoder = new TextEncoder(), files = [];
      for (const [index, item] of items.entries()) {
        files.push({ name: `images/${fileName(index)}`, data: new Uint8Array(await (await render(item, layersOf(item), settings)).arrayBuffer()) });
        files.push({ name: `text/${n(index)}.txt`, data: encoder.encode(listingText(n(index), item.copy)) });
      }
      files.push({ name: "listings.csv", data: encoder.encode(listingCsv(items.map((item, index) => ({ n: n(index), file: fileName(index), source: item.name, copy: item.copy })))) });
      files.push({ name: "listings.txt", data: encoder.encode(items.map((item, index) => listingText(n(index), item.copy)).join("\n----------\n\n")) });
      downloadBlob(zipFiles(files), `images-${n(0)}-${n(items.length - 1)}.zip`);
      set({ lastEnd: n(items.length - 1) });
    } catch (e) { setError(e instanceof Error ? e.message : "The download could not be made."); }
    setZipping(false);
  }
  async function downloadImage(item: Item, index: number) {
    try { downloadBlob(await render(item, layersOf(item), settings), fileName(index)); }
    catch (e) { setError(e instanceof Error ? e.message : "The image could not be saved."); }
  }
  const downloadText = (item: Item, index: number) => downloadBlob(new Blob([listingText(n(index), item.copy)], { type: "text/plain" }), `${n(index)}.txt`);
  const downloadCsv = () => downloadBlob(new Blob([listingCsv(items.map((item, index) => ({ n: n(index), file: fileName(index), source: item.name, copy: item.copy })))], { type: "text/csv" }), `listings-${n(0)}-${n(items.length - 1)}.csv`);
  function editItem(item: Item) { setSelectedId(item.id); setLayerId(null); editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }

  // Dragging a logo moves its centre; dragging its corner handle resizes it around that centre.
  function startDrag(e: PointerEvent, l: Layer, mode: "move" | "size") {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.preventDefault(); e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setLayerId(l.id);
    drag.current = { id: l.id, mode, dx: e.clientX - (rect.left + l.x * rect.width), dy: e.clientY - (rect.top + l.y * rect.height) };
  }
  function moveDrag(e: PointerEvent) {
    const d = drag.current, rect = stageRef.current?.getBoundingClientRect(), l = editing.find(i => i.id === d?.id);
    if (!d || !rect || !l) return;
    if (d.mode === "size") { updateLayer(l.id, { w: Math.min(1, Math.max(0.02, (2 * Math.abs(e.clientX - (rect.left + l.x * rect.width))) / rect.width)) }); return; }
    const snap = (v: number) => (Math.abs(v - 0.5) < 0.015 ? 0.5 : v);
    updateLayer(l.id, { x: snap(clamp01((e.clientX - d.dx - rect.left) / rect.width)), y: snap(clamp01((e.clientY - d.dy - rect.top) / rect.height)) });
  }
  function layerKeys(e: KeyboardEvent, l: Layer) {
    const step = e.shiftKey ? 0.05 : 0.005, moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) { e.preventDefault(); updateLayer(l.id, { x: clamp01(l.x + moves[e.key][0]), y: clamp01(l.y + moves[e.key][1]) }); }
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeLayer(l.id); }
  }
  // Snaps the logo to a corner, edge or the centre with a small margin, on this image's proportions.
  function snapTo(col: number, row: number) {
    if (!layer || !selected) return;
    const { stage } = photoStyle(selected, settings), margin = 0.04, w = layer.w, h = (layer.w * layer.aspect * stage.w) / stage.h, my = (margin * stage.w) / stage.h;
    const pos = (i: number, size: number, m: number) => [m + size / 2, 0.5, 1 - m - size / 2][i];
    updateLayer(layer.id, { x: clamp01(pos(col, w, margin)), y: clamp01(pos(row, h, my)) });
  }

  const view = selected ? photoStyle(selected, settings) : null;
  return (
    <div className="flex min-h-full flex-col">
      <ToolLayout columns="page">
        <div data-head className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 [&_h1]:text-lg [&_h1]:font-semibold [&_h1]:tracking-tight">
          <div><h1>Batch editing</h1><p className="mt-2 max-w-[60ch] text-muted-foreground">Prepare your images together, then make individual adjustments.</p></div>
          <span className="flex items-center gap-2 text-sm font-medium whitespace-nowrap text-muted-foreground">{items.length ? `${items.length} image${items.length > 1 ? "s" : ""} · ${items.filter(i => !missingCopyFields(i.copy).length).length} with title & description` : ""}</span>
        </div>
        <ToolSidebar aria-label="Bulk editor settings">
          <ToolPanel title="Images">
            
            <ImageDropzone id="bulk-images" label="Upload images" replaceLabel="Upload more" onFiles={files => void addImages(files)} />
            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Output ratio
              <Select value={settings.ratio} onChange={e => set({ ratio: e.target.value })}>{RATIOS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</Select>
            </label>
            {settings.ratio !== "original" ? (
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Framing
                <Select value={settings.fit} onChange={e => set({ fit: e.target.value as Fit })}><option value="cover">Crop to fill</option><option value="contain">Fit whole image (white edges)</option></Select>
              </label>
            ) : null}
            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">File type
              <Select value={settings.format} onChange={e => set({ format: e.target.value as Settings["format"] })}><option value="jpeg">JPG</option><option value="png">PNG (keeps transparency)</option></Select>
            </label>
          </ToolPanel>
          <Disclosure variant="frame" summary="Logos & overlays"><div className="flex flex-col gap-4 pt-5">

            <ImageDropzone id="bulk-logos" label="Upload logos" replaceLabel="Upload more" onFiles={files => void addLogos(files)} hint="PNG with transparency works best" />
            {settings.logos.length ? (
              <div className="grid grid-cols-4 gap-2">
                {settings.logos.map(logo => (
                  <div key={logo.id} className="relative [&>button:first-child]:grid [&>button:first-child]:aspect-square [&>button:first-child]:w-full [&>button:first-child]:cursor-pointer [&>button:first-child]:place-items-center [&>button:first-child]:rounded-control [&>button:first-child]:border [&>button:first-child]:bg-muted [&>button:first-child]:p-1.5 [&>button:first-child:hover]:border-primary [&>button:first-child:disabled]:opacity-60 [&_img]:max-h-full [&_img]:max-w-full [&_img]:object-contain">
                    <button type="button" onClick={() => place(logo)} title={`Place ${logo.name}`} aria-label={`Place ${logo.name}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={logo.src} alt="" />
                    </button>
                    <button type="button" className="absolute -top-1.5 -right-1.5 grid size-[18px] cursor-pointer place-items-center rounded-full bg-foreground text-background" onClick={() => set({ logos: settings.logos.filter(l => l.id !== logo.id) })} aria-label={`Remove ${logo.name}`}><X size={12} /></button>
                  </div>
                ))}
              </div>
            ) : null}
            <p className="text-sm font-normal text-muted-foreground">Click a logo to place it, then drag it on the image. Positions are saved.</p>
          </div></Disclosure>
          <Disclosure variant="frame" summary="Writing preferences"><div className="flex flex-col gap-4 pt-5">

            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Your instructions
              <Textarea rows={4} placeholder="e.g. Warm, friendly tone. Mention it makes a great gift. No emoji." value={settings.instructions} onChange={e => set({ instructions: e.target.value })} />
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Keywords & tags
              <Textarea rows={3} placeholder="Comma or line separated" value={settings.keywords} onChange={e => set({ keywords: e.target.value })} />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Title min<Input type="number" min={1} max={140} value={settings.title.min} onChange={e => set({ title: { ...settings.title, min: Number(e.target.value) } })} /></label>
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Title max<Input type="number" min={1} max={140} value={settings.title.max} onChange={e => set({ title: { ...settings.title, max: Number(e.target.value) } })} /></label>
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Description min<Input type="number" min={1} max={5000} value={settings.description.min} onChange={e => set({ description: { ...settings.description, min: Number(e.target.value) } })} /></label>
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Description max<Input type="number" min={1} max={5000} value={settings.description.max} onChange={e => set({ description: { ...settings.description, max: Number(e.target.value) } })} /></label>
            </div>
            <p className="text-sm font-normal text-muted-foreground">Character ranges include spaces. Instructions and keywords are optional; generation uses the image when they are blank.</p>
          </div></Disclosure>
          <Disclosure variant="frame" summary="File numbering"><div className="flex flex-col gap-4 pt-5">

            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Start at
              <Input type="number" min={0} value={settings.start} onChange={e => set({ start: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} />
            </label>
            <p className="text-sm font-normal text-muted-foreground">{items.length ? `These images save as ${n(0)}–${n(items.length - 1)}.` : "Images save as numbered files."}</p>
            {settings.lastEnd && settings.start !== settings.lastEnd + 1 ? <Button variant="outline" size="sm" onClick={() => set({ start: settings.lastEnd + 1 })}>Continue from {settings.lastEnd + 1}</Button> : null}
          </div></Disclosure>
        </ToolSidebar>

        <ToolWorkspace aria-label="Bulk editor" className="[&>*]:shrink-0">
          {error && <Alert variant="error" onDismiss={() => setError("")}>{error}</Alert>}
          {selected && view ? (
            <>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={generating || !missing.length} onClick={() => void generate(missing)}>{generating ? <LoaderCircle className="animate-spin" /> : <Sparkles />}{generating ? "Generating title & description…" : missing.length ? `Generate missing copy (${missing.length})` : "All copy complete"}</Button>
                {generating ? <Button size="sm" variant="outline" onClick={stop}><X />Stop</Button> : null}
                <Button size="sm" variant="outline" disabled={zipping} onClick={() => void downloadAll()}>{zipping ? <LoaderCircle className="animate-spin" /> : <Download />}Download all (ZIP)</Button>
                <Button size="sm" variant="outline" onClick={downloadCsv}><FileText />CSV</Button>
                <Button size="sm" variant="ghost" disabled={generating || zipping} onClick={clearAll}><Trash2 />Clear</Button>
              </div>
              <p className="text-sm font-normal text-muted-foreground m-0" role="status">
                {generating ? `${items.filter(i => i.ai === "working").length} generating · ${items.filter(i => i.ai === "queued").length} queued · ` : ""}
                {items.filter(i => !missingCopyFields(i.copy).length).length} of {items.length} complete
                {items.some(i => i.ai === "error") ? ` · ${items.filter(i => i.ai === "error").length} failed — retry in the row or generate missing copy` : ""}
              </p>
              <div className="overflow-x-auto rounded-panel bg-panel shadow-panel" role="region" aria-label="Image listing table" tabIndex={0}>
                <table className="w-full min-w-[860px] border-collapse text-sm [&_th]:sticky [&_th]:top-0 [&_th]:border-b [&_th]:bg-muted [&_th]:p-2.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:text-muted-foreground [&_td]:border-b [&_td]:p-2.5 [&_td]:align-top [&_tr:last-child_td]:border-b-0 [&_tr[aria-selected=true]_td]:bg-muted [&_td:nth-child(2)]:w-[120px] [&_td:nth-child(3)]:w-[26%] [&_textarea]:min-h-0 [&_textarea]:text-sm">
                  <thead><tr><th>#</th><th>Image</th><th>Title</th><th>Description</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {items.map((item, index) => {
                      const title = item.copy?.title ?? "", description = item.copy?.description ?? "", busy = item.ai === "queued" || item.ai === "working";
                      const off = (len: number, r: Range) => (len && (len < r.min || len > r.max) ? " is-off" : "");
                      return (
                        <tr key={item.id} aria-busy={busy} aria-selected={item.id === selected.id}>
                          <td className="w-12 font-semibold tabular-nums">{n(index)}</td>
                          <td><button type="button" className="block w-[100px] cursor-pointer overflow-hidden rounded-sm hover:outline-2 hover:outline-primary" onClick={() => editItem(item)} aria-label={`Edit ${item.name}`}><Thumb item={item} layers={layersOf(item)} settings={settings} /></button><span className="mt-1 block text-xs text-muted-foreground" title={item.name}>{fileName(index)}</span></td>
                          <td>
                            <Textarea rows={3} value={title} placeholder={busy ? "Writing…" : "Title"} disabled={busy} onChange={e => editCopy(item, { title: e.target.value })} aria-label={`Title for #${n(index)}`} />
                            <span className={`mt-1 flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums [&_button]:inline-grid [&_button]:cursor-pointer [&_button]:place-items-center [&_button:hover]:text-primary${off(Array.from(title).length, settings.title)}`}>{Array.from(title).length} chars · {settings.title.min}–{settings.title.max}{title ? <button type="button" onClick={() => void navigator.clipboard.writeText(title)} aria-label="Copy title"><CopyIcon size={12} /></button> : null}</span>
                          </td>
                          <td>
                            <Textarea rows={5} value={description} placeholder={busy ? "Writing…" : "Description"} disabled={busy} onChange={e => editCopy(item, { description: e.target.value })} aria-label={`Description for #${n(index)}`} />
                            <span className={`mt-1 flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums [&_button]:inline-grid [&_button]:cursor-pointer [&_button]:place-items-center [&_button:hover]:text-primary${off(Array.from(description).length, settings.description)}`}>{Array.from(description).length} chars · {settings.description.min}–{settings.description.max}{description ? <button type="button" onClick={() => void navigator.clipboard.writeText(description)} aria-label="Copy description"><CopyIcon size={12} /></button> : null}</span>
                            {item.ai === "error" ? <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums [&_button]:inline-grid [&_button]:cursor-pointer [&_button]:place-items-center [&_button:hover]:text-primary text-destructive">{item.error}</span> : null}
                          </td>
                          <td><span className={`inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-primary${item.ai === "error" ? " text-destructive" : ""}`}>
                            {busy ? <LoaderCircle className="animate-spin" size={14} /> : null}
                            {item.ai === "working" ? "Generating…" : item.ai === "queued" ? "Queued" : item.ai === "error" ? "Failed" : missingCopyFields(item.copy).length ? "Needs copy" : "Complete"}
                          </span></td>
                          <td>
                            <div className="grid grid-cols-[repeat(2,32px)] gap-1.5">
                              <Button size="icon-sm" variant="outline" onClick={() => editItem(item)} aria-label={`Edit #${n(index)}`} title="Edit image"><Pencil /></Button>
                              <Button size="icon-sm" variant="outline" disabled={generating} onClick={() => void generate([item], !missingCopyFields(item.copy).length)} aria-label={`Write copy for #${n(index)}`} title={item.ai === "error" ? "Retry missing copy" : missingCopyFields(item.copy).length ? "Generate missing copy" : "Regenerate title and description"}>{busy ? <LoaderCircle className="animate-spin" /> : item.copy ? <RotateCcw /> : <Sparkles />}</Button>
                              <Button size="icon-sm" variant="outline" onClick={() => void downloadImage(item, index)} aria-label={`Download image #${n(index)}`} title="Download image"><Download /></Button>
                              <Button size="icon-sm" variant="outline" disabled={!item.copy?.title && !item.copy?.description} onClick={() => downloadText(item, index)} aria-label={`Download text #${n(index)}`} title="Download text"><FileText /></Button>
                              <Button size="icon-sm" variant="outline" disabled={busy} onClick={() => removeItem(item)} aria-label={`Remove #${n(index)}`} title="Remove"><Trash2 /></Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <section ref={editorRef} className="flex scroll-mt-4 flex-col gap-3 rounded-panel bg-panel p-3.5 shadow-panel" aria-label="Edit image">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Button size="icon-sm" variant="outline" disabled={selectedIndex <= 0} onClick={() => { setSelectedId(items[selectedIndex - 1].id); setLayerId(null); }} aria-label="Previous image"><ChevronLeft /></Button>
                  <strong>#{n(selectedIndex)}</strong>
                  <span className="max-w-[260px] min-w-0 truncate text-muted-foreground" title={selected.name}>{selected.name}</span>
                  <Button size="icon-sm" variant="outline" disabled={selectedIndex >= items.length - 1} onClick={() => { setSelectedId(items[selectedIndex + 1].id); setLayerId(null); }} aria-label="Next image"><ChevronRight /></Button>
                  <span className="ml-auto text-xs text-muted-foreground [&_button]:cursor-pointer [&_button]:font-medium [&_button]:text-primary [&_button]:underline [&_button]:underline-offset-2">
                    {custom ? <>Own layout · <button type="button" onClick={() => { set({ layers: selected.layers }); setItems(old => old.map(i => ({ ...i, layers: undefined }))); }}>Apply to all</button> · <button type="button" onClick={() => { patch(selected.id, { layers: undefined }); setLayerId(null); }}>Use shared</button></>
                      : <>Shared layout ({items.filter(i => !i.layers).length} images) · <button type="button" onClick={() => patch(selected.id, { layers: settings.layers.map(l => ({ ...l })) })}>Customise this image</button></>}
                  </span>
                </div>
                <div className="grid place-items-center rounded-control bg-checker p-4" onPointerDown={() => setLayerId(null)}>
                  <div ref={stageRef} className="relative touch-none overflow-hidden bg-card select-none shadow-lift" style={{ aspectRatio: `${view.stage.w} / ${view.stage.h}`, width: `min(100%, ${(62 * view.stage.w) / view.stage.h}vh)` }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={selected.src} alt={selected.name} className="pointer-events-none absolute max-w-none" style={view.photo} draggable={false} />
                    {editing.map(l => (
                      <div key={l.id} role="button" tabIndex={0} aria-label={`${l.name}, drag to move; arrow keys move, Delete removes`} className={`absolute -translate-x-1/2 -translate-y-1/2 [&_img]:pointer-events-none [&_img]:block [&_img]:h-auto [&_img]:w-full [&:is(img)]:pointer-events-none [&:is(img)]:block [&:is(img)]:h-auto cursor-move outline-1 outline-offset-2 outline-transparent outline-dashed hover:outline-card/70 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary${l.id === layerId ? " outline-2 outline-solid outline-primary" : ""}`} style={layerStyle(l)}
                        onPointerDown={e => startDrag(e, l, "move")} onPointerMove={moveDrag} onPointerUp={() => { drag.current = null; }} onFocus={() => setLayerId(l.id)} onKeyDown={e => layerKeys(e, l)}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={l.src} alt="" draggable={false} />
                        {l.id === layerId ? <span className="absolute -right-[7px] -bottom-[7px] size-3.5 cursor-nwse-resize rounded-sm border-2 border-border bg-primary" onPointerDown={e => startDrag(e, l, "size")} onPointerMove={moveDrag} onPointerUp={() => { drag.current = null; }} aria-hidden /> : null}
                      </div>
                    ))}
                  </div>
                </div>
                {layer ? (
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] items-end gap-3">
                    <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Size · {Math.round(layer.w * 100)}%<input type="range" min={2} max={100} value={Math.round(layer.w * 100)} onChange={e => updateLayer(layer.id, { w: Number(e.target.value) / 100 })} /></label>
                    <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Opacity · {Math.round(layer.opacity * 100)}%<input type="range" min={10} max={100} value={Math.round(layer.opacity * 100)} onChange={e => updateLayer(layer.id, { opacity: Number(e.target.value) / 100 })} /></label>
                    <div className="grid grid-cols-[repeat(3,22px)] gap-0.5 justify-self-start [&_button]:grid [&_button]:size-[22px] [&_button]:cursor-pointer [&_button]:place-items-center [&_button]:rounded-sm [&_button]:border [&_button]:bg-card [&_button:hover]:border-primary [&_span]:size-1.5 [&_span]:rounded-[2px] [&_span]:bg-primary" role="group" aria-label="Snap position">
                      {[0, 1, 2].flatMap(row => [0, 1, 2].map(col => <button key={`${row}-${col}`} type="button" onClick={() => snapTo(col, row)} aria-label={`Snap to ${["top", "middle", "bottom"][row]} ${["left", "centre", "right"][col]}`}><span /></button>))}
                    </div>
                    <Button size="sm" variant="destructive-ghost" onClick={() => removeLayer(layer.id)}><Trash2 />Remove logo</Button>
                  </div>
                ) : <p className="text-sm font-normal text-muted-foreground">{editing.length ? "Click a logo on the image to resize or remove it." : "Upload a logo on the left and click it to place it here."}</p>}
              </section>

            </>
          ) : <div className="rounded-panel border border-dashed border-input px-6 py-12 text-center text-muted-foreground [&_h3]:mb-1.5 [&_h3]:text-lg [&_h3]:font-medium [&_h3]:text-foreground [&_p]:mx-auto [&_p]:max-w-sm [&_p]:text-sm [&_svg]:mx-auto [&_svg]:mb-4 [&_svg]:text-primary"><h3>No images yet</h3><p>Upload images to frame them, add your logo and write their listing copy.</p></div>}
        </ToolWorkspace>
      </ToolLayout>
    </div>
  );
}
