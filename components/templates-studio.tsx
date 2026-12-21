"use client";
import { Alert } from "@/components/ui/status-alert";
import { Disclosure } from "@/components/ui/disclosure";
import { ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Close as X, Download, LinkIcon as Link2, Refresh as RotateCcw, Sparkles, Spinner as LoaderCircle, Trash as Trash2 } from "@/components/ui/icons";
import { TemplateManager, TemplateMockupPanel, useTemplates } from "@/components/template-mockups";
import { LISTING_TABS, tabValues } from "@/lib/navigation";
import { useTabParam } from "@/lib/use-tab-param";
import { Button } from "@/components/ui/button";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { LISTING_DISPLAYS, type ListingDisplay } from "@/lib/ai-mockup-prompt";
import { Textarea } from "@/components/ui/textarea";
import { generate, isStopped, patternFromImage } from "@/lib/ai-mockup";
import type { Pattern } from "@/lib/types";
import { downloadBlob, readFile } from "@/lib/image";
import { safeFilename } from "@/lib/pattern";
import { runPool } from "@/lib/run-pool";
import { zipFiles } from "@/lib/zip";
import { resultBlob } from "@/lib/api-client";

// Bulk AI templates: upload images or paste image links, then each one is turned into stitches and photographed as a
// styled, framed listing image. Two run at a time (each takes about two minutes); results stay until the page closes.
type Status = "ready" | "queued" | "working" | "done" | "error";
type Item = { id: number; name: string; source: string; status: Status; step?: string; result?: { blob: Blob; url: string }; error?: string };
const CONCURRENCY = 2;
const LABEL: Record<Status, string> = { ready: "Ready", queued: "Queued", working: "Working", done: "Done", error: "Failed" };

type Mode = "ai" | "mockups";
export function TemplatesStudio() {
  const [mode] = useTabParam<Mode>(tabValues(LISTING_TABS));
  const [display, setDisplay] = useState<ListingDisplay>("auto");
  const [items, setItems] = useState<Item[]>([]);
  const [urls, setUrls] = useState("");
  const [loadingUrls, setLoadingUrls] = useState(false);
  const [error, setError] = useState("");
  const seq = useRef(0);
  const urlsRef = useRef(new Set<string>());
  // Stop aborts every template in progress and the queue behind it; a fresh controller serves the next run.
  const abort = useRef(new AbortController());
  const working = items.some(i => i.status === "queued" || i.status === "working");
  useEffect(() => {
    const created = urlsRef.current;
    return () => created.forEach(url => URL.revokeObjectURL(url));
  }, []);
  // Leaving the page would lose templates still being made.
  useEffect(() => {
    if (!working) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [working]);
  const patch = (id: number, next: Partial<Item>) => setItems(old => old.map(i => (i.id === id ? { ...i, ...next } : i)));
  const add = (name: string, source: string) => setItems(old => [...old, { id: ++seq.current, name, source, status: "ready" }]);

  async function addFiles(files: File[]) {
    setError("");
    for (const file of files) {
      try { add(file.name, await readFile(file)); }
      catch (e) { setError(`${file.name}: ${e instanceof Error ? e.message : "could not be opened."}`); }
    }
  }
  // Image hosts usually block browser requests, so the server fetches each link and returns a JPEG.
  async function addUrls() {
    const list = [...new Set(urls.split(/\s+/).map(u => u.trim()).filter(Boolean))];
    if (!list.length) return;
    setLoadingUrls(true); setError("");
    const failed: string[] = [];
    await runPool(list.map(url => async () => {
      try {
        const response = await fetch("/api/image-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "could not be loaded");
        const name = decodeURIComponent(new URL(url).pathname.split("/").pop() || new URL(url).hostname);
        add(name, await readFile(new File([await resultBlob(response)], `${name}.jpg`, { type: "image/jpeg" })));
      } catch { failed.push(url); }
    }), 4);
    setUrls(failed.join("\n"));
    if (failed.length) setError(`${failed.length} link${failed.length > 1 ? "s" : ""} could not be loaded. Use direct image links.`);
    setLoadingUrls(false);
  }
  async function create(list: Item[]) {
    if (!list.length || working) return;
    setError("");
    list.forEach(i => patch(i.id, { status: "queued", step: undefined, error: undefined }));
    const { signal } = abort.current;
    await runPool(list.map(item => async () => {
      if (signal.aborted) return;
      try {
        patch(item.id, { status: "working", step: "Stitching" });
        const { design, artwork } = await patternFromImage(item.source, item.name);
        patch(item.id, { step: "Photographing" });
        signal.throwIfAborted();
        const blob = await generate(design, artwork, signal, display), url = URL.createObjectURL(blob);
        urlsRef.current.add(url);
        patch(item.id, { status: "done", step: undefined, result: { blob, url } });
      } catch (e) {
        if (isStopped(e)) { setItems(old => old.map(i => (i.id === item.id ? { ...i, status: i.result ? "done" : "ready", step: undefined } : i))); return; }
        patch(item.id, { status: "error", step: undefined, error: e instanceof Error ? e.message : "Generation failed." });
      }
    }), CONCURRENCY);
  }
  // Templates waiting in the queue go back to how they were; ones in progress are cancelled in create().
  function stop() {
    abort.current.abort();
    abort.current = new AbortController();
    setItems(old => old.map(i => (i.status === "queued" ? { ...i, status: i.result ? "done" : "ready", step: undefined } : i)));
  }
  function remove(item: Item) {
    if (item.result) { URL.revokeObjectURL(item.result.url); urlsRef.current.delete(item.result.url); }
    setItems(old => old.filter(i => i.id !== item.id));
  }
  async function downloadAll() {
    const done = items.filter(i => i.result);
    const files = await Promise.all(done.map(async (i, n) => ({ name: `templates/${String(n + 1).padStart(2, "0")}-${safeFilename(i.name)}.jpg`, data: new Uint8Array(await i.result!.blob.arrayBuffer()) })));
    downloadBlob(zipFiles(files), "ai-templates.zip");
  }
  const pending = items.filter(i => i.status === "ready" || i.status === "error");
  const done = items.filter(i => i.status === "done").length;
  const active = items.filter(i => i.status === "queued" || i.status === "working").length;
  return (
    <div className="flex min-h-full flex-col">
      {mode === "mockups" ? <MockupTemplates /> :
      <ToolLayout columns="page">
        <div data-head className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 [&_h1]:text-lg [&_h1]:font-semibold [&_h1]:tracking-tight">
          <div><h1>Listing photos</h1><p className="mt-2 max-w-[60ch] text-muted-foreground">Turn your artwork into styled photos, ready for a listing.</p></div>
          <span className="flex items-center gap-2 text-sm font-medium whitespace-nowrap text-muted-foreground">{items.length ? `${done}/${items.length} done${active ? ` · ${active} in progress` : ""}` : ""}</span>
        </div>
        <ToolSidebar aria-label="Add images">
          <ToolPanel title="Add images">
            
            <ImageDropzone id="template-files" label="Upload images" replaceLabel="Upload more" onFiles={files => void addFiles(files)} />
<Disclosure variant="inline" summary="Use image links instead"><div className="flex flex-col gap-4 pt-5">            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Image links
              <Textarea rows={3} placeholder="One link per line" value={urls} disabled={loadingUrls} onChange={e => setUrls(e.target.value)} />
            </label>
            <Button variant="outline" disabled={loadingUrls || !urls.trim()} onClick={() => void addUrls()}>{loadingUrls ? <LoaderCircle className="animate-spin" /> : <Link2 />}Load links</Button></div></Disclosure>
          </ToolPanel>
          <Disclosure variant="frame" summary="Photo settings"><div className="flex flex-col gap-4 pt-5">

            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Frame & display
              <Select value={display} disabled={working} onChange={e => setDisplay(e.target.value as ListingDisplay)}>
                {LISTING_DISPLAYS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </Select>
            </label>
            <p className="text-sm font-normal text-muted-foreground">Close-up framing, crisp stitches and a styled setting matched to each design. Rectangular frames follow the artwork’s orientation; listing photos stay square.</p>
          </div></Disclosure>
          <ToolPanel title="Create">
            <Button disabled={working || !pending.length} onClick={() => void create(pending)}><Sparkles />Create {pending.length || ""} {pending.length === 1 ? "photo" : "photos"}</Button>
            {working ? <Button variant="outline" onClick={stop}><X />Stop all</Button> : null}
            <p className="text-sm font-normal text-muted-foreground">About 2 min each · {CONCURRENCY} at a time</p>
          </ToolPanel>
        </ToolSidebar>
        <ToolWorkspace aria-label="Templates">
          {error && <Alert variant="error" onDismiss={() => setError("")}>{error}</Alert>}
          {items.length ? (
            <>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={!done} onClick={() => void downloadAll()}><Download />Download all ({done})</Button>
                <Button size="sm" variant="ghost" disabled={working} onClick={() => { items.forEach(remove); }}><Trash2 />Clear</Button>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
                {items.map(item => (
                  <article key={item.id} className="flex flex-col gap-2.5 rounded-panel bg-panel p-2.5 shadow-panel [&_textarea]:min-h-0 [&_textarea]:text-sm">
                    <div className="relative aspect-square overflow-hidden rounded-control bg-muted [&_img]:size-full [&_img]:object-cover">
                      <Image src={item.result?.url ?? item.source} alt={item.name} width={600} height={600} unoptimized className={item.result ? "" : "object-contain! p-3"} />
                      {item.status === "working" || item.status === "queued" ? <div className="absolute inset-x-2 bottom-2 flex items-center gap-2 rounded-control bg-card/90 px-2.5 py-1.5 text-sm font-medium text-primary"><LoaderCircle className="animate-spin" size={18} />{item.step ?? LABEL[item.status]}</div> : null}
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5 [&_h3]:truncate [&_h3]:text-sm [&_h3]:font-semibold">
                      <h3 title={item.name}>{item.name}</h3>
                      <span className={`truncate text-xs ${item.status === "done" ? "text-primary" : item.status === "error" ? "text-destructive" : "text-muted-foreground"}`} title={item.error}>{item.status === "error" ? item.error : LABEL[item.status]}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {item.result ? <Button size="sm" variant="outline" fullWidth onClick={() => downloadBlob(item.result!.blob, `${safeFilename(item.name)}-template.jpg`)}><Download size={15} />JPG</Button> : null}
                      {item.status === "done" || item.status === "error" ? <Button size="icon-sm" variant="outline" onClick={() => void create([item])} disabled={working} aria-label={`Generate ${item.name} again`} title="Generate again"><RotateCcw /></Button> : null}
                      <Button size="icon-sm" variant="outline" disabled={item.status === "working" || item.status === "queued"} onClick={() => remove(item)} aria-label={`Remove ${item.name}`} title="Remove"><Trash2 /></Button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : <div className="rounded-panel border border-dashed border-input px-6 py-12 text-center text-muted-foreground [&_h3]:mb-1.5 [&_h3]:text-lg [&_h3]:font-medium [&_h3]:text-foreground [&_p]:mx-auto [&_p]:max-w-sm [&_p]:text-sm [&_svg]:mx-auto [&_svg]:mb-4 [&_svg]:text-primary"><h3>No images yet</h3><p>Upload images or paste links to start.</p></div>}
        </ToolWorkspace>
      </ToolLayout>}
    </div>
  );
}

// Mockup templates tab: the saved templates (upload, edit, delete) and mockups of uploaded design images, each
// charted like the AI photos and placed in its own random template.
function MockupTemplates() {
  const { templates, error: loadError, reload } = useTemplates();
  const [designs, setDesigns] = useState<{ id: number; source: string; pattern: Pattern }[]>([]);
  const [charting, setCharting] = useState(0);
  const [error, setError] = useState("");
  const seq = useRef(0);
  async function pick(files: File[]) {
    setError(""); setCharting(files.length);
    for (const file of files) {
      try { const source = await readFile(file), pattern = (await patternFromImage(source, file.name)).design; setDesigns(old => [...old, { id: ++seq.current, source, pattern }]); }
      catch (e) { setError(`${file.name}: ${e instanceof Error ? e.message : "could not be charted."}`); }
      setCharting(n => n - 1);
    }
  }
  return (
    <ToolLayout columns="page">
      <ToolSidebar aria-label="Design for mockups">
        <ToolPanel title="Designs">
          
          <ImageDropzone id="template-design" label="Upload design images" replaceLabel="Upload more" disabled={charting > 0} onFiles={files => void pick(files)} />
          {designs.length ? <div className="grid grid-cols-4 gap-1.5 [&_figure]:relative [&_figure]:aspect-square [&_figure]:rounded-sm [&_figure]:border [&_figure]:bg-card [&_img]:size-full [&_img]:object-contain [&_img]:p-1 [&_button]:absolute [&_button]:-top-1.5 [&_button]:-right-1.5 [&_button]:grid [&_button]:size-5.5 [&_button]:cursor-pointer [&_button]:place-items-center [&_button]:rounded-full [&_button]:border [&_button]:bg-card">{designs.map(d => (
            <figure key={d.id}>
              <Image src={d.source} alt={d.pattern.title} width={120} height={120} unoptimized />
              <button type="button" onClick={() => setDesigns(old => old.filter(x => x.id !== d.id))} aria-label={`Remove ${d.pattern.title}`}><X size={14} /></button>
            </figure>
          ))}</div> : null}
          <p className="text-sm font-normal text-muted-foreground">{charting ? `Charting ${charting}…` : "Each design is charted 80 stitches wide, like the AI photos. For a pattern you made, use Template mockups in the editor."}</p>
        </ToolPanel>
        <ToolPanel title="Mockups"><TemplateMockupPanel designs={designs.map(d => d.pattern)} disabled={charting > 0} templates={templates} reload={reload} onError={setError} /></ToolPanel>
      </ToolSidebar>
      <ToolWorkspace aria-label="Mockup templates">
        {error || loadError ? <Alert variant="error" onDismiss={() => setError("")}>{error || loadError}</Alert> : null}
        <TemplateManager templates={templates} reload={reload} />
      </ToolWorkspace>
    </ToolLayout>
  );
}
