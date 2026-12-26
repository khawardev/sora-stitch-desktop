"use client";
import { choice } from "@/lib/utils";
import { Alert } from "@/components/ui/status-alert";
import { Disclosure } from "@/components/ui/disclosure";
import { ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { NavPdf as FileText } from "@/components/ui/icons";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Close as X, Download, LinkIcon as Link2, MagicWand as Wand2, Picture as ImagePlus, Refresh as RotateCcw, Sparkles, Spinner as LoaderCircle, Trash as Trash2 } from "@/components/ui/icons";
import { ImageModelFields } from "@/components/image-model-picker";
import { SeoPanel, keywordLibrary, loadSavedKeywords, useWritesSeo } from "@/components/seo-panel";
import { Button } from "@/components/ui/button";
import { IMAGE_ACCEPT, ImageDropzone } from "@/components/ui/image-dropzone";
import { Input } from "@/components/ui/input";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { contactSheet, fetchLink, openPdf, pdfText, renderPdfPage } from "@/lib/bundle";
import { getBrowserArtwork } from "@/lib/artwork-browser";
import { PENDING_SET_KEY } from "@/lib/bundle-designs";
import { BUNDLE_LAYOUTS, MAX_BUNDLE_DESIGNS, MAX_BUNDLE_IMAGES, MAX_INSPIRATIONS, type BundleLayout, type BundleShot } from "@/lib/bundle-prompt";
import { downloadBlob, downloadFolder, jpegDataUrl, readFile } from "@/lib/image";
import { imageSettings } from "@/lib/image-model";
import { safeFilename } from "@/lib/pattern";
import { runPool } from "@/lib/run-pool";
import { SEO_KEYWORDS_KEY, seoText, type SeoResult } from "@/lib/seo";
import { jsonBody, resultBlob } from "@/lib/api-client";
import { Frame } from "@/components/ui/frame-card";

// Bundle listings: several cross stitch patterns sold together. Each design comes from its colour PDF, a template
// image, or both (files with the same name are paired). The page plans and generates the chosen number of bundle
// listing images, optionally styled after inspiration images, and writes the listing's SEO naming every design.
type PdfPart = { fileName: string; pages: number; page: number; render: string; text: string };
// `name` comes from the file; `title` is the design's listing title, typed by the user, and wins when given.
type Design = { id: number; key: string; name: string; title: string; image?: string; pdf?: PdfPart };
type Inspiration = { id: number; name: string; source: string };
type Status = "queued" | "working" | "done" | "error";
type Shot = { id: number; shot: BundleShot; status: Status; result?: { blob: Blob; url: string }; error?: string };
type Job = { brief: Record<string, unknown>; sheet: string; inspirations: string[] };
const CONCURRENCY = 3;
const PDF_ACCEPT = `application/pdf,.pdf,${IMAGE_ACCEPT}`;
const baseName = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
// A request cut short by Stop: not an error to show.
const stopped = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
const preview = (d: Design) => d.image ?? d.pdf?.render ?? "";
const designTitle = (d: Design) => d.title.trim() || d.name;
const signature = (designs: Design[]) => designs.map(d => `${d.id}:${designTitle(d)}`).join("|");

// Designs sent from the Bundle designs page: their PNGs are in this browser's artwork store, with titles.
async function readPendingSet() {
  const raw = sessionStorage.getItem(PENDING_SET_KEY);
  if (!raw) return null;
  sessionStorage.removeItem(PENDING_SET_KEY);
  const pending = JSON.parse(raw) as { name?: unknown; designs?: { browserId?: unknown; title?: unknown }[] };
  const designs: { title: string; image: string }[] = [];
  for (const d of (Array.isArray(pending.designs) ? pending.designs : []).slice(0, MAX_BUNDLE_DESIGNS)) {
    const saved = typeof d.browserId === "string" ? await getBrowserArtwork(d.browserId) : undefined;
    if (!saved) continue;
    const title = (typeof d.title === "string" && d.title.trim() ? d.title.trim() : saved.title).slice(0, 140);
    designs.push({ title, image: await readFile(new File([saved.blob], `${safeFilename(title)}.png`, { type: "image/png" })) });
  }
  return { name: typeof pending.name === "string" ? pending.name.trim().slice(0, 140) : "", designs };
}

async function post(url: string, body: unknown, signal?: AbortSignal) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: await jsonBody(body), signal });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "The request failed. Please retry.");
  return response;
}

export function BundleStudio() {
  const [designs, setDesigns] = useState<Design[]>([]);
  const [inspirations, setInspirations] = useState<Inspiration[]>([]);
  const [designLinks, setDesignLinks] = useState("");
  const [inspirationLinks, setInspirationLinks] = useState("");
  const [loading, setLoading] = useState<"designs" | "inspirations" | null>(null);
  const [title, setTitle] = useState("");
  const [naming, setNaming] = useState(false);
  const [count, setCount] = useState(4);
  const [layouts, setLayouts] = useState<BundleLayout[]>([]);
  const [headline, setHeadline] = useState("");
  const [notes, setNotes] = useState("");
  const [withSeo, setWithSeo] = useState(true), shopSeo = useWritesSeo();
  const [planning, setPlanning] = useState(false);
  const [shots, setShots] = useState<Shot[]>([]);
  const [seo, setSeo] = useState<{ result: SeoResult; signature: string } | null>(null);
  const [seoBusy, setSeoBusy] = useState(false);
  const [savedKeywords, setSavedKeywords] = useState<string[]>([]);
  const [error, setError] = useState("");
  const seq = useRef(0);
  // Designs are changed through `commit` so files added one after another always see the latest list.
  const designsRef = useRef<Design[]>([]);
  const pdfs = useRef(new Map<number, PDFDocumentProxy>());
  const urls = useRef(new Set<string>());
  // Stop aborts the planning and every image in flight or queued; a fresh controller serves the next run.
  const abort = useRef(new AbortController());
  const job = useRef<Job | null>(null);
  const commit = (next: Design[]) => { designsRef.current = next; setDesigns(next); };
  const working = planning || seoBusy || shots.some(s => s.status === "queued" || s.status === "working");

  useEffect(() => {
    // Read after mount, since browser storage is not available while rendering on the server.
    void Promise.resolve().then(() => setSavedKeywords(loadSavedKeywords()));
    void readPendingSet().then(set => {
      if (!set?.designs.length) return;
      const list = set.designs.map(d => ({ id: ++seq.current, key: d.title.toLowerCase(), name: d.title, title: d.title, image: d.image }));
      designsRef.current = list;
      setDesigns(list);
      if (set.name) setTitle(set.name);
    }, e => setError(message(e, "The designs could not be opened.")));
    const created = urls.current, docs = pdfs.current;
    return () => { created.forEach(url => URL.revokeObjectURL(url)); docs.forEach(doc => void doc.loadingTask.destroy()); };
  }, []);
  // Leaving the page would lose images still being made.
  useEffect(() => {
    if (!working) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [working]);

  // A PDF and an image with the same file name are one design; otherwise each file starts a new one.
  function attach(name: string, part: { image: string } | { pdf: PdfPart; doc: PDFDocumentProxy }) {
    const key = baseName(name).toLowerCase(), kind = "image" in part ? "image" : "pdf";
    const list = designsRef.current, match = list.find(d => d.key === key && !d[kind]);
    if (!match && list.length >= MAX_BUNDLE_DESIGNS) throw new Error(`A bundle holds up to ${MAX_BUNDLE_DESIGNS} designs.`);
    const id = match?.id ?? ++seq.current;
    if ("doc" in part) pdfs.current.set(id, part.doc);
    const fields = "image" in part ? { image: part.image } : { pdf: part.pdf };
    commit(match ? list.map(d => (d.id === id ? { ...d, ...fields } : d)) : [...list, { id, key, name: baseName(name) || `Design ${list.length + 1}`, title: "", ...fields }]);
  }
  async function readPdf(file: Blob, fileName: string) {
    const doc = await openPdf(await file.arrayBuffer());
    try { return { doc, pdf: { fileName, pages: doc.numPages, page: 1, render: await renderPdfPage(doc, 1), text: await pdfText(doc) } }; }
    catch (e) { void doc.loadingTask.destroy(); throw e; }
  }
  const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  async function addDesignFiles(files: File[]) {
    setError("");
    setLoading("designs");
    // PDFs first, so a matching image joins its PDF rather than starting a design of its own.
    for (const file of [...files].sort((a, b) => Number(isPdf(b)) - Number(isPdf(a)))) {
      try { attach(file.name, isPdf(file) ? await readPdf(file, file.name) : { image: await readFile(file) }); }
      catch (e) { setError(`${file.name}: ${message(e, "could not be opened.")}`); }
    }
    setLoading(null);
  }
  async function addDesignLinks() {
    const list = [...new Set(designLinks.split(/\s+/).filter(Boolean))];
    if (!list.length) return;
    setError("");
    setLoading("designs");
    const failed: string[] = [];
    for (const url of list) {
      try {
        const { name, blob, pdf } = await fetchLink(url);
        attach(name, pdf ? await readPdf(blob, name) : { image: await readFile(new File([blob], `${baseName(name)}.jpg`, { type: "image/jpeg" })) });
      } catch { failed.push(url); }
    }
    setDesignLinks(failed.join("\n"));
    if (failed.length) setError(`${failed.length} link${failed.length > 1 ? "s" : ""} could not be loaded. Use direct links to images or PDFs.`);
    setLoading(null);
  }
  async function setDesignImage(design: Design, file: File) {
    try {
      const image = await readFile(file);
      commit(designsRef.current.map(d => (d.id === design.id ? { ...d, image } : d)));
    } catch (e) { setError(message(e, "The image could not be opened.")); }
  }
  async function turnPage(design: Design, delta: number) {
    const doc = pdfs.current.get(design.id), pdf = design.pdf;
    if (!doc || !pdf) return;
    const page = Math.min(pdf.pages, Math.max(1, pdf.page + delta));
    try {
      const render = await renderPdfPage(doc, page);
      commit(designsRef.current.map(d => (d.id === design.id && d.pdf ? { ...d, pdf: { ...d.pdf, page, render } } : d)));
    } catch (e) { setError(message(e, "That page could not be shown.")); }
  }
  function removeDesign(design: Design) {
    void pdfs.current.get(design.id)?.loadingTask.destroy();
    pdfs.current.delete(design.id);
    commit(designsRef.current.filter(d => d.id !== design.id));
  }
  function move(design: Design, delta: number) {
    const list = [...designsRef.current], from = list.findIndex(d => d.id === design.id), to = from + delta;
    if (to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
    commit(list);
  }
  const retitle = (design: Design, title: string) => commit(designsRef.current.map(d => (d.id === design.id ? { ...d, title } : d)));

  async function addInspiration(name: string, source: string) {
    const small = await jpegDataUrl(source, 1024, 0.88);
    setInspirations(old => (old.length >= MAX_INSPIRATIONS ? old : [...old, { id: ++seq.current, name, source: small }]));
  }
  async function addInspirationFiles(files: File[]) {
    setError("");
    for (const file of files.slice(0, MAX_INSPIRATIONS)) {
      try { await addInspiration(file.name, await readFile(file)); }
      catch (e) { setError(`${file.name}: ${message(e, "could not be opened.")}`); }
    }
  }
  async function addInspirationLinks() {
    const list = [...new Set(inspirationLinks.split(/\s+/).filter(Boolean))].slice(0, MAX_INSPIRATIONS);
    if (!list.length) return;
    setError("");
    setLoading("inspirations");
    const failed: string[] = [];
    for (const url of list) {
      try {
        const response = await post("/api/image-url", { url });
        await addInspiration(url, await readFile(new File([await resultBlob(response)], "inspiration.jpg", { type: "image/jpeg" })));
      } catch { failed.push(url); }
    }
    setInspirationLinks(failed.join("\n"));
    if (failed.length) setError(`${failed.length} inspiration link${failed.length > 1 ? "s" : ""} could not be loaded. Use direct image links.`);
    setLoading(null);
  }

  const brief = (list: Design[], name = title.trim()) => ({ title: name, designs: list.map(d => ({ name: designTitle(d), text: d.pdf?.text ?? "" })), count, layouts, headline: headline.trim(), notes: notes.trim() });
  // A bundle name made from the design titles; also run on Create when the name is left empty.
  async function suggestName(list = designsRef.current) {
    if (list.length < 2) { setError("Add at least 2 designs first."); return ""; }
    setNaming(true);
    try {
      const { name } = await (await post("/api/bundle/name", { ...brief(list, ""), count: 1 })).json();
      setTitle(name);
      return String(name);
    } catch (e) { setError(`Bundle name: ${message(e, "could not be suggested.")}`); return ""; }
    finally { setNaming(false); }
  }
  function saveKeywords(next: string[]) {
    setSavedKeywords(next);
    try { localStorage.setItem(SEO_KEYWORDS_KEY, JSON.stringify(next)); } catch { /* keywords still apply until the page closes */ }
  }
  async function writeSeo(list = designsRef.current, name = title.trim()) {
    if (list.length < 2) { setError("Add at least 2 designs for the bundle SEO."); return; }
    setSeoBusy(true);
    try {
      const previews = await Promise.all(list.map(d => jpegDataUrl(preview(d), 512, 0.82)));
      const response = await post("/api/bundle/seo", { ...brief(list, name), count: 1, previews, aiMockups: shots.some(s => s.result), keywords: keywordLibrary(savedKeywords) });
      setSeo({ result: await response.json(), signature: signature(list) });
    } catch (e) { setError(`SEO: ${message(e, "could not be written.")}`); }
    finally { setSeoBusy(false); }
  }
  const patchShot = (id: number, next: Partial<Shot>) => setShots(old => old.map(s => (s.id === id ? { ...s, ...next } : s)));
  async function makeImage(id: number, shot: BundleShot, signal = abort.current.signal) {
    if (!job.current || signal.aborted) return;
    patchShot(id, { status: "working", error: undefined });
    try {
      const { brief: base, sheet, inspirations: refs } = job.current;
      const blob = await resultBlob(await post("/api/bundle/image", { ...base, shot, sheet, inspirations: refs, image: imageSettings() }, signal));
      const url = URL.createObjectURL(blob);
      urls.current.add(url);
      setShots(old => old.map(s => {
        if (s.id !== id) return s;
        if (s.result) { URL.revokeObjectURL(s.result.url); urls.current.delete(s.result.url); }
        return { ...s, status: "done", result: { blob, url } };
      }));
    } catch (e) {
      if (stopped(e)) setShots(old => old.map(s => (s.id === id ? { ...s, status: s.result ? "done" : "error", error: s.result ? undefined : "Stopped" } : s)));
      else patchShot(id, { status: "error", error: message(e, "Generation failed.") });
    }
  }
  // Queued images are marked stopped (each can be generated again); ones in progress are cancelled in makeImage().
  function stop() {
    abort.current.abort();
    abort.current = new AbortController();
    setShots(old => old.map(s => (s.status === "queued" ? { ...s, status: s.result ? "done" : "error", error: s.result ? undefined : "Stopped" } : s)));
  }
  async function create() {
    const list = designsRef.current;
    if (list.length < 2) { setError("Add at least 2 designs to make a bundle."); return; }
    setError("");
    setPlanning(true);
    const { signal } = abort.current;
    try {
      const name = title.trim() || (await suggestName(list));
      const sheet = await contactSheet(await Promise.all(list.map(d => jpegDataUrl(preview(d), 768, 0.88))));
      job.current = { brief: brief(list, name), sheet, inspirations: inspirations.map(i => i.source) };
      if (withSeo && shopSeo) void writeSeo(list, name);
      const plan: { shots: BundleShot[] } = await (await post("/api/bundle/plan", { ...job.current.brief, sheet, inspirations: job.current.inspirations }, signal)).json();
      shots.forEach(s => { if (s.result) { URL.revokeObjectURL(s.result.url); urls.current.delete(s.result.url); } });
      const next = plan.shots.map(shot => ({ id: ++seq.current, shot, status: "queued" as const }));
      setShots(next);
      setPlanning(false);
      await runPool(next.map(s => () => makeImage(s.id, s.shot, signal)), CONCURRENCY);
    } catch (e) { if (!stopped(e)) setError(message(e, "The bundle could not be planned.")); }
    finally { setPlanning(false); }
  }
  async function downloadAll() {
    const name = safeFilename(title || seo?.result.title.split(/[,|-]/)[0] || "cross-stitch-bundle");
    const files = await Promise.all(shots.filter(s => s.result).map(async (s, n) => ({ name: `${name}/images/${String(n + 1).padStart(2, "0")}-${name}.jpg`, data: new Uint8Array(await s.result!.blob.arrayBuffer()) })));
    if (seo) files.push({ name: `${name}/${name}-etsy-seo.txt`, data: new TextEncoder().encode(seoText(seo.result)) });
    await downloadFolder(files, `${name}`);
  }

  const done = shots.filter(s => s.status === "done").length;
  const active = shots.filter(s => s.status === "queued" || s.status === "working").length;
  return (
    <div className="flex min-h-full flex-col">
      <ToolLayout columns="page">
        <div data-head className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 [&_h1]:text-lg [&_h1]:font-semibold [&_h1]:tracking-tight">
          <div><h1>Bundle listings</h1><p className="mt-2 max-w-[60ch] text-muted-foreground">Bring your designs together in one ready-to-use listing.</p></div>
          <span className="flex items-center gap-2 text-sm font-medium whitespace-nowrap text-muted-foreground">{shots.length ? `${done}/${shots.length} images done${active ? ` · ${active} in progress` : ""}` : ""}</span>
        </div>
        <ToolSidebar aria-label="Bundle designs">
          <ToolPanel title="Add your designs">
            
            <ImageDropzone id="bundle-designs" label="Upload PDFs or images" replaceLabel="Upload more" accept={PDF_ACCEPT} hint="Colour PDFs and template images · same file name pairs them" disabled={loading === "designs"} onFiles={files => void addDesignFiles(files)} />
<Disclosure variant="inline" summary="Use links instead"><div className="flex flex-col gap-4 pt-5">            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Design links
              <Textarea rows={3} placeholder="PDF or image links, one per line" value={designLinks} disabled={loading === "designs"} onChange={e => setDesignLinks(e.target.value)} />
            </label>
            <Button variant="outline" disabled={loading === "designs" || !designLinks.trim()} onClick={() => void addDesignLinks()}>{loading === "designs" ? <LoaderCircle className="animate-spin" /> : <Link2 />}Load links</Button></div></Disclosure>
          </ToolPanel>
          <Disclosure variant="frame" summary="Add inspiration"><div className="flex flex-col gap-4 pt-5">

            {inspirations.length ? (
              <div className="grid grid-cols-3 gap-2 [&_button]:absolute [&_button]:top-1 [&_button]:right-1 [&_button]:grid [&_button]:size-5.5 [&_button]:cursor-pointer [&_button]:place-items-center [&_button]:rounded-full [&_button]:bg-card/90">
                {inspirations.map(i => (
                  <div key={i.id} className="relative aspect-square overflow-hidden rounded-control bg-muted [&_img]:size-full [&_img]:object-cover">
                    <Image src={i.source} alt={`Inspiration ${i.name}`} width={200} height={200} unoptimized />
                    <button type="button" aria-label="Remove inspiration" onClick={() => setInspirations(old => old.filter(x => x.id !== i.id))}><X size={14} /></button>
                  </div>
                ))}
              </div>
            ) : null}
            {inspirations.length < MAX_INSPIRATIONS ? (
              <>
                <ImageDropzone id="bundle-inspiration" label="Upload bundle examples" replaceLabel="Upload more" onFiles={files => void addInspirationFiles(files)} />
                <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Inspiration links
                  <Textarea rows={2} placeholder="Image links, one per line" value={inspirationLinks} disabled={loading === "inspirations"} onChange={e => setInspirationLinks(e.target.value)} />
                </label>
                <Button variant="outline" disabled={loading === "inspirations" || !inspirationLinks.trim()} onClick={() => void addInspirationLinks()}>{loading === "inspirations" ? <LoaderCircle className="animate-spin" /> : <Link2 />}Load links</Button>
              </>
            ) : null}
          </div></Disclosure>

          <ToolPanel title="Listing settings">
            
            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal"><span className="flex items-baseline gap-1.5">Bundle name<span className="pl-1 font-normal text-muted-foreground text-sm font-normal text-muted-foreground">optional</span></span>
              <div className="flex gap-2">
                <Input value={title} maxLength={140} placeholder="Made from the design titles" onChange={e => setTitle(e.target.value)} />
                <Button variant="outline" disabled={naming || designs.length < 2} onClick={() => void suggestName()} title="Suggest a name from the design titles">{naming ? <LoaderCircle className="animate-spin" /> : <Wand2 />}Suggest</Button>
              </div>
              <span className="text-sm font-normal text-muted-foreground">Left empty, a name is made from the design titles when you create.</span>
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Number of images
              <Select value={count} onChange={e => setCount(Number(e.target.value))}>
                {Array.from({ length: MAX_BUNDLE_IMAGES }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n} {n === 1 ? "image" : "images"}</option>)}
              </Select>
            </label>
<Disclosure variant="inline" summary="Choose layouts" meta={<>Automatic by default</>}><div className="flex flex-col gap-4 pt-5"><fieldset className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal m-0 flex flex-col gap-2 border-0 p-0 [&_legend]:mb-2">
              <legend><span className="flex items-baseline gap-1.5">Layouts<span className="pl-1 font-normal text-muted-foreground text-sm font-normal text-muted-foreground">{layouts.length ? `${layouts.length} chosen · used in turn` : "none chosen · auto mix"}</span></span></legend>
              {BUNDLE_LAYOUTS.map(l => {
                const on = layouts.includes(l.id);
                return (
                  <label key={l.id} className={`flex cursor-pointer items-center gap-2.5 rounded-control border py-2 pr-2.5 pl-3 transition-colors [&_input]:shrink-0 [&_input]:accent-primary [&_span]:flex [&_span]:min-w-0 [&_span]:flex-col [&_span]:gap-0.5 [&_strong]:text-sm [&_strong]:font-semibold [&_small]:text-xs [&_small]:text-muted-foreground ${choice(on)}`}>
                    <input type="checkbox" checked={on} onChange={() => setLayouts(old => (on ? old.filter(x => x !== l.id) : BUNDLE_LAYOUTS.map(x => x.id).filter(x => x === l.id || old.includes(x))))} />
                    <Image src={`/bundle-layouts/${l.id}.jpg`} alt={`Example of the ${l.label} layout`} width={240} height={240} className="size-[76px] shrink-0 rounded-control border object-cover" />
                    <span><strong>{l.label}</strong><small>{l.hint}</small></span>
                  </label>
                );
              })}
              {inspirations.length ? <span className="text-sm font-normal text-muted-foreground">Your inspiration images also guide the layout and style.</span> : null}
            </fieldset></div></Disclosure>
<Disclosure variant="inline" summary="Custom text & direction"><div className="flex flex-col gap-4 pt-5">            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal"><span className="flex items-baseline gap-1.5">Banner text<span className="pl-1 font-normal text-muted-foreground text-sm font-normal text-muted-foreground">optional</span></span>
              <Input value={headline} maxLength={80} placeholder="e.g. 8 Cross Stitch Patterns" onChange={e => setHeadline(e.target.value)} />
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal"><span className="flex items-baseline gap-1.5">Extra direction<span className="pl-1 font-normal text-muted-foreground text-sm font-normal text-muted-foreground">optional</span></span>
              <Textarea rows={2} maxLength={600} placeholder="e.g. warm cottage colours, white frames" value={notes} onChange={e => setNotes(e.target.value)} />
            </label></div></Disclosure>
          </ToolPanel>
          <Disclosure variant="frame" summary="Image model"><div className="flex flex-col gap-4 pt-5">

            <ImageModelFields />
          </div></Disclosure>
          <ToolPanel title="Create">
            {shopSeo ? <label className="flex items-center gap-2 text-base"><input type="checkbox" checked={withSeo} onChange={e => setWithSeo(e.target.checked)} />Also write title, description and tags</label> : null}
            <Button disabled={designs.length < 2 || working || naming || Boolean(loading)} onClick={() => void create()}>
              {planning ? <LoaderCircle className="animate-spin" /> : <Sparkles />}{planning ? "Planning images…" : `Create ${count} bundle ${count === 1 ? "image" : "images"}`}
            </Button>
            {planning || active ? <Button variant="outline" onClick={stop}><X />Stop</Button> : null}
            <p className="text-sm font-normal text-muted-foreground">{designs.length < 2 ? "Add at least 2 designs." : `${designs.length} designs · about 2 min per image · ${CONCURRENCY} at a time`}</p>
          </ToolPanel>
                </ToolSidebar>
        <ToolWorkspace aria-label="Bundle">
          {error && <Alert variant="error" onDismiss={() => setError("")}>{error}</Alert>}

          <Frame title={`Designs in this bundle · ${designs.length}`} actions={<>{loading === "designs" ? <LoaderCircle className="animate-spin" size={18} /> : null}</>}>
          {designs.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-3">
              {designs.map((d, i) => (
                <article key={d.id} className="flex min-w-0 flex-col gap-2.5 rounded-control border p-2.5 [&_textarea]:min-h-0 [&_textarea]:text-sm">
                  <div className="relative aspect-square overflow-hidden rounded-control bg-muted [&_img]:size-full [&_img]:object-cover">
                    <Image src={preview(d)} alt={designTitle(d)} width={400} height={400} unoptimized />
                    <span className="absolute top-1.5 left-1.5 grid size-6 place-items-center rounded-full bg-foreground text-xs font-semibold text-background">{i + 1}</span>
                  </div>
                  <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Design title
                    <Textarea rows={2} value={d.title} maxLength={140} placeholder="e.g. Snowy Fox Christmas Cross Stitch Pattern" onChange={e => retitle(d, e.target.value)} />
                    <span className="text-sm font-normal text-muted-foreground" title={d.name}>{d.title.trim() ? "Used for the bundle name, images and SEO" : `Empty: uses the file name “${d.name}”`}</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                    {d.pdf ? (
                      <span className="inline-flex items-center gap-1" title={d.pdf.fileName}>
                        <FileText size={13} />PDF
                        {d.pdf.pages > 1 && !d.image ? (
                          <>
                            <Button size="icon-sm" variant="ghost" disabled={d.pdf.page <= 1} onClick={() => void turnPage(d, -1)} aria-label="Previous PDF page"><ChevronLeft /></Button>
                            p.{d.pdf.page}/{d.pdf.pages}
                            <Button size="icon-sm" variant="ghost" disabled={d.pdf.page >= d.pdf.pages} onClick={() => void turnPage(d, 1)} aria-label="Next PDF page"><ChevronRight /></Button>
                          </>
                        ) : null}
                      </span>
                    ) : null}
                    {d.image ? <span>Template image</span> : null}
                  </div>
                  <div className="mt-auto flex flex-col gap-1.5">
                    <Button size="sm" variant="outline" fullWidth asChild>
                      <label className="cursor-pointer">
                        <ImagePlus />{d.image ? "Replace image" : "Add image"}
                        <input type="file" accept={IMAGE_ACCEPT} className="sr-only" onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void setDesignImage(d, file); }} />
                      </label>
                    </Button>
                    <div className="flex gap-1.5 [&>:last-child]:ml-auto">
                    <Button size="icon-sm" variant="outline" disabled={i === 0} onClick={() => move(d, -1)} aria-label="Move earlier" title="Move earlier"><ArrowLeft /></Button>
                    <Button size="icon-sm" variant="outline" disabled={i === designs.length - 1} onClick={() => move(d, 1)} aria-label="Move later" title="Move later"><ArrowRight /></Button>
                    <Button size="icon-sm" variant="outline" disabled={planning} onClick={() => removeDesign(d)} aria-label={`Remove ${designTitle(d)}`} title="Remove"><Trash2 /></Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : <div className="px-6 py-8 text-center text-muted-foreground [&_h3]:mb-1.5 [&_h3]:text-lg [&_h3]:font-medium [&_h3]:text-foreground [&_p]:mx-auto [&_p]:max-w-sm [&_p]:text-sm [&_svg]:mx-auto [&_svg]:mb-4 [&_svg]:text-primary"><h3>No designs yet</h3><p>Upload the colour PDF and template image of each design, or paste links. A PDF and image with the same file name become one design. Then type each design’s title.</p></div>}
          </Frame>

          {shots.length || planning ? (
            <Frame title="Bundle images" actions={<Button size="sm" disabled={!done} onClick={() => void downloadAll()}><Download />Download all{seo ? " + SEO" : ""} ({done})</Button>}>
              {planning ? <p className="text-sm font-normal text-muted-foreground inline-flex items-center gap-2"><LoaderCircle className="animate-spin" size={16} />Planning {count} distinct layouts…</p> : null}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
                {shots.map((s, n) => (
                  <article key={s.id} className="flex flex-col gap-2.5 rounded-control border p-2.5 [&_textarea]:min-h-0 [&_textarea]:text-sm">
                    <div className="relative aspect-square overflow-hidden rounded-control bg-muted [&_img]:size-full [&_img]:object-cover">
                      {s.result ? <Image src={s.result.url} alt={`Bundle image ${n + 1}`} width={600} height={600} unoptimized /> : null}
                      {s.status === "working" || s.status === "queued" ? <div className="absolute inset-x-2 bottom-2 flex items-center gap-2 rounded-control bg-card/90 px-2.5 py-1.5 text-sm font-medium text-primary"><LoaderCircle className="animate-spin" size={18} />{s.status === "working" ? "Generating" : "Queued"}</div> : null}
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5 [&_h3]:truncate [&_h3]:text-sm [&_h3]:font-semibold">
                      <h3 title={s.shot.layout}>Image {n + 1}</h3>
                      <span className={`truncate text-xs ${s.status === "done" ? "text-primary" : s.status === "error" ? "text-destructive" : "text-muted-foreground"}`} title={s.error ?? s.shot.layout}>{s.status === "error" ? s.error : s.shot.layout}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {s.result ? <Button size="sm" variant="outline" fullWidth onClick={() => downloadBlob(s.result!.blob, `bundle-image-${n + 1}.jpg`)}><Download size={15} />JPG</Button> : null}
                      {s.status === "done" || s.status === "error" ? <Button size="icon-sm" variant="outline" onClick={() => void makeImage(s.id, s.shot)} aria-label={`Generate image ${n + 1} again`} title="Generate again"><RotateCcw /></Button> : null}
                    </div>
                  </article>
                ))}
              </div>
            </Frame>
          ) : null}

          {shopSeo ? <Frame title="Etsy SEO">
            <SeoPanel
              bare
              seo={seo?.result ?? null}
              stale={Boolean(seo && seo.signature !== signature(designs))}
              busy={seoBusy}
              disabled={designs.length < 2}
              filename={`${safeFilename(title || "cross-stitch-bundle")}-etsy-seo.txt`}
              saved={savedKeywords}
              onSavedChange={saveKeywords}
              onGenerate={() => void writeSeo()}
              intro="Reads every design and its PDF text, then writes one bundle title, a description listing each design, and 13 tags."
            />
          </Frame> : null}
        </ToolWorkspace>

      </ToolLayout>
    </div>
  );
}
