"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { NavPdf as FileText, Cursor as MousePointer2 } from "@/components/ui/icons";
import { Check, ChevronLeft, ChevronRight, Download, Refresh as RotateCcw, Spinner as LoaderCircle, Trash as Trash2, Unlink as Link2Off, Upload } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Tabs } from "@/components/ui/segmented";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { openPdf, renderPdfPage } from "@/lib/bundle";
import { DEFAULT_PDF_OPTIONS, PDF_EDITOR_MAX_BYTES, PDF_EDITOR_MAX_PAGES, type PdfEditOptions, type PdfRegion, type PdfScan } from "@/lib/pdf-editor-options";
import { Frame } from "@/components/ui/frame-card";

type Source = { file: File; pdf: PDFDocumentProxy; scan: PdfScan };
type Result = { blob: Blob; pdf: PDFDocumentProxy; scan: PdfScan };
const percent = (value: number) => `${Math.round(value * 1000) / 10}%`;
const boxStyle = (region: PdfRegion) => ({ left: percent(region.x), top: percent(region.y), width: percent(region.width), height: percent(region.height) });

// One worker per call: terminating it is the only way to stop MuPDF mid-edit.
async function requestPdf(file: Blob, action: "inspect" | "edit", signal: AbortSignal, options?: PdfEditOptions): Promise<{ scan?: PdfScan; pdf?: Uint8Array<ArrayBuffer> }> {
  const bytes = await file.arrayBuffer();
  signal.throwIfAborted();
  const worker = new Worker(new URL("../lib/pdf-editor-worker.ts", import.meta.url));
  try {
    return await new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data);
      worker.onerror = () => reject(new Error("The PDF could not be processed. Please try again."));
      worker.postMessage({ bytes, action, options }, [bytes]);
    });
  } finally { worker.terminate(); }
}

function PdfPreview({ pdf, page, regions, onAdd, onRemove, editable }: {
  pdf: PDFDocumentProxy; page: number; regions: PdfRegion[]; onAdd: (region: PdfRegion) => void; onRemove: (index: number) => void; editable: boolean;
}) {
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<PdfRegion | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    let active = true;
    renderPdfPage(pdf, page, 1600).then(src => { if (active) setImage(src); }).catch(() => { if (active) setError("This page could not be previewed. Try another page or PDF."); });
    return () => { active = false; };
  }, [pdf, page]);
  function point(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) };
  }
  function rectangle(end: { x: number; y: number }) {
    const origin = start.current!;
    return { x: Math.min(origin.x, end.x), y: Math.min(origin.y, end.y), width: Math.abs(end.x - origin.x), height: Math.abs(end.y - origin.y) };
  }
  return <div className="flex h-[60svh] min-h-60 flex-col items-center overflow-auto bg-muted p-4 lg:h-[min(76svh,940px)] lg:min-h-[450px] lg:p-7">
    {error ? <p role="alert">{error}</p> : !image ? <p className="m-auto flex items-center gap-2.5 text-sm text-muted-foreground" role="status"><LoaderCircle size={18} className="animate-spin" /> Rendering page…</p> :
      <div className={`relative w-full max-w-[850px] shrink-0 bg-white leading-none select-none [&>img]:pointer-events-none [&>img]:block [&>img]:h-auto [&>img]:w-full ${editable ? "cursor-crosshair touch-none" : ""}`}
        onPointerDown={event => { if (!editable || event.button !== 0 || regions.length >= 50) return; start.current = point(event); event.currentTarget.setPointerCapture(event.pointerId); setDraft(null); }}
        onPointerMove={event => { if (start.current) setDraft(rectangle(point(event))); }}
        onPointerUp={event => { if (!start.current) return; const region = rectangle(point(event)); start.current = null; setDraft(null); if (region.width > 0.003 && region.height > 0.003) onAdd(region); }}
        onPointerCancel={() => { start.current = null; setDraft(null); }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt={`PDF page ${page}. Use the removal area controls for keyboard access.`} draggable={false} />
        {regions.map((region, index) => <div className="pointer-events-none absolute bg-destructive/15 outline-1 outline-destructive" key={index} style={boxStyle(region)}>
          <span className="absolute top-0 left-0 block bg-destructive px-1.5 text-[10px] leading-[18px] text-white">{index + 1}</span>
          {editable && <button type="button" aria-label={`Remove area ${index + 1}`} className="pointer-events-auto absolute top-0 right-0 flex size-6 cursor-pointer items-center justify-center bg-destructive text-white" onPointerDown={event => event.stopPropagation()} onClick={() => onRemove(index)}><Trash2 size={13} /></button>}
        </div>)}
        {draft && <div className="pointer-events-none absolute bg-destructive/15 outline-1 outline-destructive border border-dashed border-destructive" style={boxStyle(draft)} />}
      </div>}
  </div>;
}

function CleanupOption({ title, description, checked, onChange }: { title: string; description: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <label className="mt-5 flex cursor-pointer items-start gap-2.5 [&_input]:mt-1 [&_strong]:block [&_strong]:text-sm [&_strong]:font-medium [&_small]:mt-1 [&_small]:block [&_small]:text-xs [&_small]:text-muted-foreground"><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} /><span><strong>{title}</strong><small>{description}</small></span></label>;
}

function PdfFilePicker({ busy, label, onFile }: { busy: string; label: string; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const element = input.current;
    if (!element) return;
    const consume = () => {
      const file = element.files?.[0];
      if (!file) return;
      element.value = "";
      onFile(file);
    };
    element.addEventListener("change", consume);
    // Native file inputs work before hydration. Recover selections made before
    // React attached, as well as selections restored when returning to this page.
    consume();
    return () => element.removeEventListener("change", consume);
  }, [onFile]);
  return <label className="grid max-w-full gap-2 text-left text-sm data-[disabled=true]:opacity-45 [&>span]:flex [&>span]:items-center [&>span]:gap-2 [&>span]:font-medium [&>input]:block [&>input]:min-h-11 [&>input]:w-full [&>input]:max-w-xs [&>input]:cursor-pointer [&>input]:rounded-control [&>input]:border [&>input]:border-input [&>input]:bg-background [&>input]:p-1.5 [&>input]:text-sm [&>input]:file:mr-2.5 [&>input]:file:cursor-pointer [&>input]:file:rounded-full [&>input]:file:border-0 [&>input]:file:bg-primary [&>input]:file:px-3 [&>input]:file:py-1.5 [&>input]:file:text-primary-foreground" data-disabled={!!busy}>
    <span>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <Upload size={16} />}{busy || label}</span>
    <input ref={input} type="file" accept="application/pdf,.pdf" disabled={!!busy} />
  </label>;
}

export function PdfEditorStudio() {
  const [source, setSource] = useState<Source | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [options, setOptions] = useState<PdfEditOptions>(DEFAULT_PDF_OPTIONS);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [showResult, setShowResult] = useState(true);
  const controller = useRef<AbortController | null>(null);
  const documents = useRef(new Set<PDFDocumentProxy>());
  const currentSource = useRef<Source | null>(null);
  const currentResult = useRef<Result | null>(null);
  const disposal = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Fast Refresh replays effects while retaining the uploaded document state.
    // Dispose only when the component actually leaves, not during that replay.
    if (disposal.current !== null) clearTimeout(disposal.current);
    const opened = documents.current;
    return () => {
      disposal.current = setTimeout(() => {
        controller.current?.abort();
        opened.forEach(pdf => { void pdf.loadingTask.destroy().catch(() => {}); });
        opened.clear();
      }, 0);
    };
  }, []);
  useEffect(() => {
    if (!source) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [source]);

  function forget(pdf: PDFDocumentProxy | undefined) {
    if (!pdf) return;
    documents.current.delete(pdf); void pdf.loadingTask.destroy().catch(() => {});
  }
  function update(patch: Partial<PdfEditOptions>) {
    setOptions(previous => ({ ...previous, ...patch }));
    setResult(null); forget(currentResult.current?.pdf); currentResult.current = null;
    setError("");
  }
  function addRegion(region: PdfRegion) {
    const regions = options.scope === "page" && options.page !== page ? [] : options.regions;
    if (regions.length < 50) update({ page, regions: [...regions, region] });
  }
  async function upload(file: File) {
    if (file.size > PDF_EDITOR_MAX_BYTES || !file.name.toLowerCase().endsWith(".pdf")) { setError("Choose a PDF smaller than 200 MB."); return; }
    controller.current?.abort();
    const abort = new AbortController(); controller.current = abort;
    setBusy("Opening and scanning PDF…"); setError("");
    let pdf: PDFDocumentProxy | undefined;
    try {
      // Inspect first: reject encrypted/oversized PDFs before starting a preview worker.
      const { scan } = await requestPdf(file, "inspect", abort.signal) as { scan: PdfScan };
      pdf = await openPdf(await file.arrayBuffer(), PDF_EDITOR_MAX_BYTES);
      if (abort.signal.aborted) { void pdf.loadingTask.destroy().catch(() => {}); return; }
      documents.current.add(pdf);
      forget(currentSource.current?.pdf); forget(currentResult.current?.pdf);
      const next = { file, pdf, scan }; currentSource.current = next; currentResult.current = null;
      setSource(next); setResult(null); setPage(1); setOptions({ ...DEFAULT_PDF_OPTIONS, regions: [] }); setShowResult(true);
    } catch (failure) {
      if (!abort.signal.aborted) { setError(failure instanceof Error ? failure.message : "This PDF could not be opened."); if (pdf) forget(pdf); }
    } finally { if (!abort.signal.aborted) setBusy(""); }
  }
  async function exportPdf() {
    if (!source) return;
    const abort = new AbortController(); controller.current = abort;
    setBusy("Applying edits and verifying PDF…"); setError("");
    let pdf: PDFDocumentProxy | undefined;
    try {
      const { pdf: edited } = await requestPdf(source.file, "edit", abort.signal, options) as { pdf: Uint8Array<ArrayBuffer> };
      const blob = new Blob([edited], { type: "application/pdf" });
      const { scan } = await requestPdf(blob, "inspect", abort.signal) as { scan: PdfScan };
      if ((options.removeLinks && (scan.links || scan.externalActions)) || (options.flattenForms && scan.fields) || (options.cleanMetadata && scan.hasMetadata)) throw new Error("The cleanup could not be verified. Try an optimized copy of this PDF.");
      pdf = await openPdf(await blob.arrayBuffer(), PDF_EDITOR_MAX_BYTES);
      if (abort.signal.aborted) { void pdf.loadingTask.destroy().catch(() => {}); return; }
      documents.current.add(pdf); forget(currentResult.current?.pdf);
      const next = { blob, pdf, scan }; currentResult.current = next;
      setResult(next); setShowResult(true);
    } catch (failure) {
      if (!abort.signal.aborted) { setError(failure instanceof Error ? failure.message : "The PDF could not be edited."); if (pdf) forget(pdf); }
    } finally { if (!abort.signal.aborted) setBusy(""); }
  }
  function download() {
    if (!source || !result) return;
    const url = URL.createObjectURL(result.blob), anchor = document.createElement("a");
    anchor.href = url; anchor.download = `${source.file.name.replace(/\.pdf$/i, "")}-edited.pdf`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const viewingResult = !!result && showResult;
  const activePdf = viewingResult ? result.pdf : source?.pdf;
  const regionsVisible = !viewingResult && (options.scope === "all" || page === options.page);
  const changed = options.regions.length > 0 || options.removeLinks || options.annotations !== "keep" || options.cleanMetadata || options.flattenForms;

  return <div className="flex min-h-full flex-col">
    <main className="mx-auto w-full max-w-[1080px] p-4 pb-10 min-[1000px]:p-8">
      <div className="mb-4 flex flex-col items-start gap-5 md:flex-row md:items-center md:justify-between [&_h1]:text-lg [&_h1]:font-semibold [&_h1]:tracking-tight [&_p]:mt-1.5 [&_p]:text-muted-foreground"><div><h1>PDF editor</h1><p>Remove repeated text. Clean up links, comments and document details.</p></div>
        {source && <PdfFilePicker busy={busy} label="Change PDF" onFile={file => void upload(file)} />}
      </div>
      {error && <div className="mb-5 rounded-control border border-destructive bg-muted px-4.5 py-3.5 text-sm text-destructive" role="alert">{error}</div>}
      {!source ? <Frame title="PDF" padding="sm"><ImageDropzone id="pdf-file" icon={FileText} accept="application/pdf,.pdf" label={busy || "Choose a PDF"} replaceLabel="Choose a PDF" hint={`Drop a PDF here, then draw over the text you want to remove · up to 200 MB · ${PDF_EDITOR_MAX_PAGES} pages · your original stays unchanged`} disabled={!!busy} onFile={file => void upload(file)} className="min-h-[280px]" /></Frame> : <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start">
        <aside className="w-full rounded-frame bg-tray p-1 [&_fieldset]:m-0 [&_fieldset]:min-w-0 [&_fieldset]:overflow-hidden [&_fieldset]:rounded-panel [&_fieldset]:border-0 [&_fieldset]:bg-panel [&_fieldset]:p-0 [&_fieldset]:shadow-panel" aria-label="PDF editing options"><div className="flex min-h-10 items-center pl-2.5 text-sm font-semibold">Options</div><fieldset disabled={!!busy}>
          <section className="border-b p-5 last:border-b-0 [&_h2]:mb-3 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-[15px] [&_h2]:font-semibold [&>p]:mb-3.5 [&>p]:text-xs [&>p]:text-muted-foreground flex items-center gap-3 [&>svg]:shrink-0 [&>svg]:text-primary [&>div]:min-w-0 [&_strong]:block [&_strong]:truncate [&_strong]:text-sm [&_strong]:font-medium [&_small]:mt-0.5 [&_small]:block [&_small]:text-xs [&_small]:text-muted-foreground"><FileText size={20} /><div><strong title={source.file.name}>{source.file.name}</strong><small>{source.scan.pages} pages · {(source.file.size / 1024 / 1024).toFixed(1)} MB</small></div></section>
          <section className="border-b p-5 last:border-b-0 [&_h2]:mb-3 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-[15px] [&_h2]:font-semibold [&>p]:mb-3.5 [&>p]:text-xs [&>p]:text-muted-foreground">
            <h2><MousePointer2 size={17} /> Remove text areas</h2><p>Draw a box on the original preview. Text touching the box is permanently removed.</p>
            <label className="mt-4 mb-2 block text-xs font-medium" htmlFor="pdf-scope">Apply selected areas to</label>
            <Select id="pdf-scope" value={options.scope} onChange={event => update({ scope: event.target.value as "all" | "page", page })}><option value="all">Every page, same relative position</option><option value="page">Page {options.scope === "page" ? options.page : page} only</option></Select>
            {source.scan.mixedSizes && options.scope === "all" && <p className="mt-3 mb-0! text-[11px]">Pages have different sizes. Boxes scale proportionally to each visible page. Review each edited page.</p>}
            <div className="mt-3.5 flex items-center justify-between text-xs"><span>{options.regions.length} selected {options.regions.length === 1 ? "area" : "areas"}</span><Button size="sm" variant="ghost" disabled={!options.regions.length} onClick={() => update({ regions: [] })}><RotateCcw size={13} /> Clear</Button></div>
            {options.regions.map((region, index) => <div className="flex items-center justify-between border-b py-1 text-xs [&_small]:ml-3 [&_small]:text-muted-foreground [&_small]:tabular-nums" key={index}><span>Area {index + 1}<small>{percent(region.width)} × {percent(region.height)}</small></span><Button variant="ghost" size="icon" aria-label={`Delete area ${index + 1}`} onClick={() => update({ regions: options.regions.filter((_, i) => i !== index) })}><Trash2 size={14} /></Button></div>)}
            <details className="mt-3.5 text-xs [&_summary]:cursor-pointer [&_summary]:text-primary"><summary>Add area with keyboard</summary><form onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); const region = { x: Number(data.get("x")) / 100, y: Number(data.get("y")) / 100, width: Number(data.get("width")) / 100, height: Number(data.get("height")) / 100 }; if (region.x + region.width > 1 || region.y + region.height > 1) { setError("The area extends beyond the page. Reduce its position or size."); return; } addRegion(region); }}>
              <div className="my-3 grid grid-cols-2 gap-2.5 [&_label]:text-xs [&_label]:text-muted-foreground [&_input]:mt-1 [&_input]:block [&_input]:min-h-9 [&_input]:w-full [&_input]:rounded-sm [&_input]:border [&_input]:border-input [&_input]:bg-background [&_input]:px-2 [&_input]:py-1 [&_input]:text-foreground">{([ ["x", "Left", 0], ["y", "Top", 90], ["width", "Width", 100], ["height", "Height", 10] ] as const).map(([name, label, initial]) => <label key={name}>{label} (%)<input name={name} type="number" min={name === "width" || name === "height" ? 0.1 : 0} max="100" step="0.1" defaultValue={initial} required /></label>)}</div>
              <Button type="submit" variant="outline" size="sm" disabled={options.regions.length >= 50}>Add area</Button></form></details>
            <CleanupOption title="Also remove image pixels" description="Use for scanned text. Clears pixels inside boxes; keeps surrounding images." checked={options.redactImages} onChange={redactImages => update({ redactImages })} />
            <p className="mt-3 mb-0! text-[11px]">Text removal keeps artwork underneath. Enable image removal for scans. Outlined vector lettering is preserved.</p>
          </section>
          <section className="border-b p-5 last:border-b-0 [&_h2]:mb-3 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-[15px] [&_h2]:font-semibold [&>p]:mb-3.5 [&>p]:text-xs [&>p]:text-muted-foreground"><h2><Link2Off size={17} /> Document cleanup</h2>
            <CleanupOption title="Remove hyperlinks & external actions" description="Removes clickable links, URI actions and external / script actions throughout the PDF." checked={options.removeLinks} onChange={removeLinks => update({ removeLinks })} />
            <label className="mt-4 mb-2 block text-xs font-medium" htmlFor="pdf-annotations">Annotation filter</label>
            <Select id="pdf-annotations" value={options.annotations} onChange={event => update({ annotations: event.target.value as PdfEditOptions["annotations"] })}><option value="keep">Keep annotations</option><option value="comments">Remove comments & markup</option><option value="all">Remove all annotations except form fields</option></Select>
            <CleanupOption title="Clean document metadata" description="Removes document properties, XMP metadata and editing history data (PieceInfo)." checked={options.cleanMetadata} onChange={cleanMetadata => update({ cleanMetadata })} />
            <CleanupOption title="Flatten form fields" description="Keeps current field appearances as page content. Fields become static; this does not prevent future PDF editing." checked={options.flattenForms} onChange={flattenForms => update({ flattenForms })} />
            {!!source.scan.fields && !!options.regions.length && !options.flattenForms && <p className="mt-3 mb-0! text-[11px]">This PDF has form fields. Enable flattening to remove selected text inside filled fields.</p>}
          </section>
          <section className="border-b p-5 last:border-b-0 [&_h2]:mb-3 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-[15px] [&_h2]:font-semibold [&>p]:mb-3.5 [&>p]:text-xs [&>p]:text-muted-foreground grid gap-3 [&_small]:text-[11px] [&_small]:text-muted-foreground"><Button className="w-full" disabled={!!busy || !changed} onClick={() => void exportPdf()}>{busy ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}{busy || "Apply edits & preview"}</Button>
            {result && <Button className="w-full" onClick={download}><Download size={16} /> Download edited PDF</Button>}
            <small>All cleanup options apply to the whole document. Area removal follows your page selection.</small>
          </section>
        </fieldset></aside>
        <div className="min-w-0 rounded-frame bg-tray p-1 max-lg:order-first lg:sticky lg:top-4"><div className="flex min-h-10 items-center pl-2.5 text-sm font-semibold">Preview</div><section className="w-full min-w-0 overflow-hidden rounded-panel bg-panel shadow-panel" aria-label="PDF preview" aria-busy={!!busy}>
          <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5"><div className="flex items-center gap-1.5 text-xs tabular-nums [&_input]:mx-1 [&_input]:h-8 [&_input]:w-12 [&_input]:rounded-sm [&_input]:border [&_input]:border-input [&_input]:bg-background [&_input]:p-1 [&_input]:text-center"><Button size="icon" variant="ghost" aria-label="Previous page" disabled={page === 1 || !!busy} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /></Button>
            <label>Page <input aria-label="Page number" type="number" min="1" max={source.scan.pages} value={page} disabled={!!busy} onChange={event => { const next = Number(event.target.value); if (Number.isInteger(next) && next >= 1 && next <= source.scan.pages) setPage(next); }} /> of {source.scan.pages}</label>
            <Button size="icon" variant="ghost" aria-label="Next page" disabled={page === source.scan.pages || !!busy} onClick={() => setPage(page + 1)}><ChevronRight size={17} /></Button></div>
            {result ? <Tabs id="pdf-version" panels={false} value={showResult ? "edited" : "original"} onValueChange={v => setShowResult(v === "edited")} items={[{ value: "original", label: "Original" }, { value: "edited", label: "Edited" }]} /> : <span className="text-xs text-muted-foreground">Drag to mark an area</span>}
          </div>
          {activePdf && <PdfPreview key={`${activePdf.fingerprints[0]}-${viewingResult ? "edited" : "original"}-${page}`} pdf={activePdf} page={page} editable={!viewingResult && !busy} regions={regionsVisible ? options.regions : []} onAdd={addRegion} onRemove={index => update({ regions: options.regions.filter((_, i) => i !== index) })} />}
          <div className="flex items-center gap-2 border-t px-4.5 py-3 text-[11px] text-muted-foreground [&>svg]:shrink-0 [&>svg]:text-primary" role="status">{result && showResult ? <><Check size={16} /><span>Edited PDF ready · {result.scan.links} links · {result.scan.annotations} annotations · {result.scan.fields} form fields remaining</span></> : <><FileText size={16} /><span>Scan: {source.scan.links} links · {source.scan.externalActions} external actions · {source.scan.annotations} annotations · {source.scan.fields} form fields</span></>}</div>
        </section></div>
      </div>}
      <div className="mt-4 max-w-[80ch] px-2.5 text-xs text-muted-foreground [&_p+p]:mt-2"><p>Files are processed in your browser and never uploaded. Preview and review the exported pages before sharing.</p><p>Visible URL text remains unless selected for removal; some readers may automatically recognize it as a link. Metadata cleanup covers PDF properties and XMP, not personal information in page content, retained comments or attachments. Editing invalidates digital signatures.</p></div>
    </main>
  </div>;
}
