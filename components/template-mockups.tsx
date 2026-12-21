"use client";
import { Alert } from "@/components/ui/status-alert";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Save } from "@/components/ui/icons";
import { Alert as AlertTriangle, ArrowLeft, Download, Pencil, MagicWand as Wand2, Plus, Sparkles, Spinner as LoaderCircle, Trash as Trash2 } from "@/components/ui/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Frame } from "@/components/ui/frame-card";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Input } from "@/components/ui/input";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { Tabs } from "@/components/ui/segmented";
import { downloadBlob, jpegDataUrl, readFile } from "@/lib/image";
import { safeFilename } from "@/lib/pattern";
import { previewPng } from "@/lib/render";
import { cropFor, cropProblems, DEFAULT_PADDING, deriveCrop, EDITOR_RATIOS, outputSize, renderTemplateMockup, safeZoneWarnings, type Box, type MockupTemplate, type Overlay, type TemplateKind, type TemplateRatio } from "@/lib/template-mockup";
import type { Pattern } from "@/lib/types";
import { zipFiles } from "@/lib/zip";
import { jsonBody } from "@/lib/api-client";

// Custom mockup templates: upload a blank hoop/frame/flat-lay background once, mark the subject no crop may cut, the
// pattern area and one crop per ratio, then render any pattern into it at every ratio. Saved in Blob via
// /api/templates (the MCP tools use the same store and the same renderer).
const loadImg = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new window.Image();
  img.crossOrigin = "anonymous";
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error("The image could not be loaded."));
  img.src = src;
});
async function templatesApi<T>(method: string, body?: unknown, query = ""): Promise<T> {
  const response = await fetch(`/api/templates${query}`, { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: await jsonBody(body) } : {}) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "The template request failed.");
  return data;
}
export function useTemplates(kind: TemplateKind = "cross-stitch") {
  const [templates, setTemplates] = useState<MockupTemplate[] | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try { setTemplates((await templatesApi<{ templates: MockupTemplate[] }>("GET", undefined, `?kind=${kind}`)).templates); setError(""); }
    catch (e) { setTemplates([]); setError(e instanceof Error ? e.message : "Templates could not be loaded."); }
  }, [kind]);
  useEffect(() => { void Promise.resolve().then(reload); }, [reload]);
  return { templates, error, reload };
}
const canvasJpeg = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error("Could not encode the image."))), "image/jpeg", 0.92));
const centre = (o: Overlay): Box => ({ x: o.x - o.width / 2, y: o.y - o.height / 2, width: o.width, height: o.height });
const ratioAspect = (r: string) => { const [w, h] = r.split(":").map(Number); return w / h; };

// A box over the background, in 0-1 shares: drag to move, drag the corner (or Shift+arrows) to resize. `aspect` locks
// the box's pixel shape (crops, circles). `guides` are other boxes drawn faintly for reference.
function BoxEditor({ src, size, box, onChange, aspect, round, label, guides = [] }: {
  src: string; size: { width: number; height: number }; box: Box; onChange: (box: Box) => void; aspect?: number; round?: boolean; label: string; guides?: { box: Box; round?: boolean; label: string }[];
}) {
  const area = useRef<HTMLDivElement>(null);
  const ratio = aspect ? (size.width / size.height) / aspect : 0; // height share per width share
  const fit = (b: Box): Box => {
    let width = Math.min(Math.max(b.width, 0.03), 1), height = ratio ? width * ratio : Math.min(Math.max(b.height, 0.03), 1);
    if (ratio && height > 1) { height = 1; width = 1 / ratio; }
    return { x: Math.min(Math.max(b.x, 0), 1 - width), y: Math.min(Math.max(b.y, 0), 1 - height), width, height };
  };
  function drag(e: React.PointerEvent, mode: "move" | "resize") {
    e.preventDefault(); e.stopPropagation();
    const rect = area.current!.getBoundingClientRect(), start = { x: e.clientX, y: e.clientY, box };
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - start.x) / rect.width, dy = (ev.clientY - start.y) / rect.height, b = start.box;
      if (mode === "move") return onChange(fit({ ...b, x: b.x + dx, y: b.y + dy }));
      const width = Math.min(b.width + (ratio ? Math.max(dx, dy / ratio) : dx), 1 - b.x);
      onChange(fit({ ...b, width: ratio ? Math.min(width, (1 - b.y) / ratio) : width, height: Math.min(b.height + dy, 1 - b.y) }));
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  function key(e: React.KeyboardEvent) {
    const step = 0.005, d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    onChange(fit(e.shiftKey ? { ...box, width: box.width + d[0] + (ratio ? d[1] / ratio : 0), height: box.height + d[1] } : { ...box, x: box.x + d[0], y: box.y + d[1] }));
  }
  const style = (b: Box) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.width * 100}%`, height: `${b.height * 100}%` });
  return (
    <div ref={area} className="relative mx-auto touch-none overflow-hidden rounded-control bg-muted select-none [&_img]:pointer-events-none [&_img]:object-fill" style={{ aspectRatio: `${size.width} / ${size.height}`, width: `min(100%, ${(70 * size.width / size.height).toFixed(2)}vh)` }}>
      <Image src={src} alt="Template background" fill unoptimized draggable={false} />
      {guides.map(g => <div key={g.label} className={`pointer-events-none absolute z-[1] border-2 border-dashed border-card/80 [&>span]:absolute [&>span]:top-1 [&>span]:left-1 [&>span]:rounded-sm [&>span]:bg-card/90 [&>span]:px-1.5 [&>span]:text-xs [&>span]:font-medium${g.round ? " rounded-full" : ""}`} style={style(g.box)}><span>{g.label}</span></div>)}
      <div role="slider" tabIndex={0} aria-label={`${label}: drag to move, arrow keys move, Shift+arrows resize`} aria-valuenow={Math.round(box.x * 1000) / 10} aria-valuetext={`x ${box.x.toFixed(3)}, y ${box.y.toFixed(3)}, width ${box.width.toFixed(3)}, height ${box.height.toFixed(3)}`}
        className={`absolute cursor-move border-2 border-primary bg-card/10 shadow-[0_0_0_9999px_rgb(0_0_0/.3)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring [&>span]:absolute [&>span]:top-1 [&>span]:left-1 [&>span]:rounded-sm [&>span]:bg-card/90 [&>span]:px-1.5 [&>span]:text-xs [&>span]:font-medium${round ? " rounded-full [&>span]:left-1/2 [&>span]:-translate-x-1/2" : ""}`} style={style(box)} onPointerDown={e => drag(e, "move")} onKeyDown={key}>
        <span>{label}</span>
        <i className="absolute -right-[9px] -bottom-[9px] size-[18px] cursor-nwse-resize rounded-sm border-2 border-primary bg-card" onPointerDown={e => drag(e, "resize")} />
      </div>
    </div>
  );
}

type Step = "subject" | "overlay" | "crops";
// The upload flow (new template) or the "Edit template" screen (every setting of an existing one). "Auto-detect" asks
// the server to find the subject, the pattern area and the crops (the same detection as MCP's upload_template).
function TemplateEditor({ existing, kind, onDone, onCancel }: { existing?: MockupTemplate; kind: TemplateKind; onDone: () => void; onCancel: () => void }) {
  const embroidery = kind === "embroidery", area = embroidery ? "Design area" : "Pattern area";
  const [src, setSrc] = useState(existing?.backgroundImage ?? "");
  const [size, setSize] = useState(existing ? { width: existing.backgroundWidth, height: existing.backgroundHeight } : null);
  const [name, setName] = useState(existing?.name ?? "");
  const [step, setStep] = useState<Step>("subject");
  const [subject, setSubject] = useState<Box>(existing?.subjectBox ?? { x: 0.15, y: 0.15, width: 0.7, height: 0.7 });
  const [shape, setShape] = useState<Overlay["shape"]>(existing?.overlay.shape ?? "circle");
  const [overlayBox, setOverlayBox] = useState<Box | null>(existing ? centre(existing.overlay) : null);
  const [rotation, setRotation] = useState(existing?.overlay.rotation ?? 0);
  const [crops, setCrops] = useState<Record<string, Box>>(existing?.crops ?? {});
  const [included, setIncluded] = useState<string[]>(existing ? Object.keys(existing.crops) : [...EDITOR_RATIOS]);
  const [ratio, setRatio] = useState<string>("1:1");
  const [padding, setPadding] = useState(existing?.padding ?? DEFAULT_PADDING);
  const [detecting, setDetecting] = useState(false);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const background = useRef<HTMLImageElement | null>(null), sample = useRef<HTMLImageElement | null>(null);

  async function pick(file: File) {
    setError("");
    try {
      // 2400px JPEG keeps the upload under the server's body limit; boxes are shares, so the scale does not matter.
      const url = await jpegDataUrl(await readFile(file), 2400, 0.9), img = await loadImg(url);
      setSrc(url); setSize({ width: img.naturalWidth, height: img.naturalHeight }); setCrops({}); setOverlayBox(null);
      if (!name) setName(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 120));
    } catch (e) { setError(e instanceof Error ? e.message : "The image could not be opened."); }
  }
  async function detect() {
    setDetecting(true); setError("");
    try {
      // An existing template's background is a Blob URL: send it as a data URL like a fresh upload.
      const image = src.startsWith("data:") ? src : await jpegDataUrl(src, 2400, 0.9);
      const found = await templatesApi<{ overlay: Overlay; subjectBox: Box; crops: Record<string, Box>; skipped: Record<string, string>; notes: string[] }>("POST", { image, kind }, "/detect");
      setSubject(found.subjectBox); setShape(found.overlay.shape); setRotation(found.overlay.rotation); setOverlayBox(centre(found.overlay));
      setCrops(found.crops); setIncluded(Object.keys(found.crops));
      const skipped = Object.values(found.skipped);
      if (skipped.length || found.notes.length) setError([...found.notes, ...skipped.map(m => `Skipped: ${m}`)].join("\n"));
      setStep("crops");
    } catch (e) { setError(e instanceof Error ? e.message : "Auto-detect failed. Set the areas by hand."); }
    finally { setDetecting(false); }
  }
  const dims = size ?? { width: 1, height: 1 };
  const circleBox = (b: Box) => ({ ...b, height: (b.width * dims.width) / dims.height });
  const oBox = overlayBox ?? { x: subject.x + subject.width * 0.15, y: subject.y + subject.height * 0.15, width: subject.width * 0.7, height: subject.height * 0.7 };
  const overlay: Overlay = { shape, rotation, ...(shape === "circle" ? (() => { const b = circleBox(oBox); return { x: b.x + b.width / 2, y: b.y + b.height / 2, width: b.width, height: b.height }; })() : { x: oBox.x + oBox.width / 2, y: oBox.y + oBox.height / 2, width: oBox.width, height: oBox.height }) };
  const base = { backgroundWidth: dims.width, backgroundHeight: dims.height, subjectBox: subject };
  const cropOf = (r: string) => crops[r] ?? deriveCrop(base, r as TemplateRatio);
  const problems = Object.fromEntries(included.map(r => [r, cropProblems(base, r, cropOf(r))]));
  const blocked = included.some(r => problems[r].length) || !included.includes("1:1") || !name.trim();
  const draft: MockupTemplate = { id: "", kind, name, backgroundImage: src, ...base, overlay, crops: Object.fromEntries(included.map(r => [r, cropOf(r)])), safeTop: existing?.safeTop ?? 0.12, safeBottom: existing?.safeBottom ?? 0.12, padding, createdAt: "" };

  // Live previews with the sample goose inside the pattern area, one per included ratio.
  const key = JSON.stringify([src, draft.overlay, draft.crops, padding]);
  useEffect(() => {
    if (!src || step !== "crops") return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        background.current = background.current?.src === src ? background.current : await loadImg(src);
        sample.current ??= await loadImg("/example-goose.png");
        const next: Record<string, string> = {};
        for (const r of Object.keys(draft.crops)) { const s = outputSize(draft, r as TemplateRatio, 360); next[r] = renderTemplateMockup(background.current, sample.current, draft, draft.crops[r], s.width, s.height).toDataURL("image/jpeg", 0.85); }
        if (live) setPreviews(next);
      } catch (e) { if (live) setError(e instanceof Error ? e.message : "Preview failed."); }
    }, 200);
    return () => { live = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` covers everything the preview draws
  }, [key, step]);

  async function save() {
    setSaving(true); setError("");
    try {
      if (existing) await templatesApi("PATCH", { templateId: existing.id, name: name.trim(), overlay, subjectBox: subject, crops: draft.crops, removeCrops: Object.keys(existing.crops).filter(r => !included.includes(r)), padding });
      else await templatesApi("POST", { name: name.trim(), kind, image: src, overlay, subjectBox: subject, crops: draft.crops, padding });
      onDone();
    } catch (e) { setError(e instanceof Error ? e.message : "The template could not be saved."); }
    finally { setSaving(false); }
  }
  const steps: { value: Step; label: string }[] = [{ value: "subject", label: "1 · Subject" }, { value: "overlay", label: `2 · ${area}` }, { value: "crops", label: "3 · Crops" }];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}><ArrowLeft />Back to templates</Button>
        <h2 className="text-lg font-medium">{existing ? `Edit template · ${existing.name}` : "Upload template"}</h2>
        {src ? <Button size="sm" variant="outline" className="ml-auto" disabled={detecting} onClick={() => void detect()}>{detecting ? <LoaderCircle className="animate-spin" /> : <Wand2 />}Auto-detect areas</Button> : null}
      </div>
      {error && <Alert variant="error"><span className="whitespace-pre-line">{error}</span></Alert>}
      {!src ? <ImageDropzone id="template-background" label={embroidery ? "Upload a blank background (hoop, t-shirt, hoodie, tote, cap…)" : "Upload a blank background (hoop, frame or flat lay)"} replaceLabel="Replace background" onFile={file => void pick(file)} /> : (
        <>
          <Tabs id="template-steps" value={step} onValueChange={setStep} items={steps} />
          {step === "subject" && <>
            <p className="text-sm font-normal text-muted-foreground">Drag the box over everything no crop may cut: {embroidery ? "the whole hoop or the whole product." : "the whole hoop or frame and its fabric (for a flat lay, the fabric and the props to keep)."}</p>
            <BoxEditor src={src} size={dims} box={subject} onChange={setSubject} label="Subject" />
          </>}
          {step === "overlay" && <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Shape
                <Select value={shape} onChange={e => setShape(e.target.value as Overlay["shape"])}><option value="circle">Circle (hoop)</option><option value="rect">{embroidery ? "Rectangle (product placement)" : "Rectangle (frame, flat lay)"}</option></Select>
              </label>
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Rotation (°)<Input type="number" min={-180} max={180} value={rotation} onChange={e => setRotation(Number(e.target.value) || 0)} /></label>
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Space around the design (%)<Input type="number" min={0} max={40} value={Math.round(padding * 100)} onChange={e => setPadding(Math.min(0.4, Math.max(0, (Number(e.target.value) || 0) / 100)))} /></label>
            </div>
            <p className="text-sm font-normal text-muted-foreground">Drag the {shape === "circle" ? "circle" : "box"} to where the {embroidery ? "embroidery design (e.g. centre chest)" : "stitched pattern"} goes.</p>
            <BoxEditor src={src} size={dims} box={shape === "circle" ? circleBox(oBox) : oBox} onChange={b => setOverlayBox(b)} aspect={shape === "circle" ? 1 : undefined} round={shape === "circle"} label={embroidery ? "Design" : "Pattern"} guides={[{ box: subject, label: "Subject" }]} />
          </>}
          {step === "crops" && <>
            <div className="flex flex-wrap gap-3">
              {(["1:1", "4:3", "4:5", "2:3", "9:16"] as const).map(r => (
                <label key={r} className="flex items-center gap-2 text-base"><Checkbox checked={included.includes(r)} disabled={r === "1:1"} onCheckedChange={v => setIncluded(old => (v === true ? [...old, r] : old.filter(x => x !== r)))} />{r}</label>
              ))}
            </div>
            <Tabs id="template-ratio" value={included.includes(ratio) ? ratio : "1:1"} onValueChange={setRatio} items={included.map(r => ({ value: r, label: `${r}${problems[r]?.length ? " ⚠" : ""}` }))} />
            <p className="text-sm font-normal text-muted-foreground">Move and resize the {ratio} frame until the subject is framed well. It is locked to {ratio}{ratio === "9:16" ? ` and should keep the pattern out of the top and bottom ${Math.round(draft.safeTop * 100)}% (app buttons)` : ""}.</p>
            {problems[ratio]?.map(p => <Alert key={p} variant="error">{p}</Alert>)}
            {ratio === "9:16" && safeZoneWarnings(draft, "9:16", cropOf("9:16")).map(w => <p key={w} className="text-sm font-normal text-muted-foreground">⚠ {w}</p>)}
            <BoxEditor src={src} size={dims} box={cropOf(ratio)} onChange={b => setCrops(old => ({ ...old, [ratio]: b }))} aspect={ratioAspect(ratio)} label={`${ratio} crop`} guides={[{ box: subject, label: "Subject" }, { box: centre(overlay), round: shape === "circle", label: embroidery ? "Design" : "Pattern" }]} />
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,160px),1fr))] gap-3 [&_figure]:flex [&_figure]:flex-col [&_figure]:gap-1.5 [&_img]:h-auto [&_img]:w-full [&_img]:rounded-sm [&_img]:border [&_figcaption]:flex [&_figcaption]:flex-wrap [&_figcaption]:items-center [&_figcaption]:gap-1.5 [&_figcaption]:text-sm [&_figcaption]:font-medium">
              {included.map(r => previews[r] ? <figure key={r}><Image src={previews[r]} alt={`${r} preview`} width={360} height={360} unoptimized /><figcaption>{r}{problems[r].length ? " · cuts the subject" : ""}</figcaption></figure> : null)}
            </div>
            {<label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Template name<Input maxLength={120} value={name} onChange={e => setName(e.target.value)} placeholder={embroidery ? "White tee - centre chest" : "Wooden hoop - blank Aida"} /></label>}
            <Button disabled={blocked || saving} onClick={() => void save()}>{saving ? <LoaderCircle className="animate-spin" /> : <Save />}{existing ? "Save changes" : "Save template"}</Button>
            {blocked && !saving ? <p className="text-sm font-normal text-muted-foreground">{!name.trim() ? "Name the template. " : ""}Every included crop must keep the subject before saving.</p> : null}
          </>}
          {step !== "crops" && <Button onClick={() => setStep(step === "subject" ? "overlay" : "crops")}>Next</Button>}
        </>
      )}
    </div>
  );
}

// Grid of saved templates with "Upload template", "Edit" and delete.
export function TemplateManager({ templates, reload, kind = "cross-stitch" }: { templates: MockupTemplate[] | null; reload: () => Promise<void>; kind?: TemplateKind }) {
  const [editing, setEditing] = useState<MockupTemplate | "new" | null>(null);
  const [error, setError] = useState("");
  async function remove(t: MockupTemplate) {
    if (!window.confirm(`Delete the template "${t.name}"? Its background is deleted too.`)) return;
    try { await templatesApi("DELETE", undefined, `?id=${encodeURIComponent(t.id)}`); await reload(); }
    catch (e) { setError(e instanceof Error ? e.message : "The template could not be deleted."); }
  }
  if (editing) return <TemplateEditor existing={editing === "new" ? undefined : editing} kind={kind} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); void reload(); }} />;
  return (
    <Frame title={kind === "embroidery" ? "Embroidery templates" : "Mockup templates"} actions={<Button size="sm" onClick={() => setEditing("new")}><Plus />Upload template</Button>}>
      {error && <Alert variant="error">{error}</Alert>}
      {templates === null ? <p className="text-sm font-normal text-muted-foreground"><LoaderCircle className="animate-spin inline" size={14} /> Loading templates…</p> : templates.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          {templates.map(t => (
            <article key={t.id} className="flex flex-col gap-2.5 rounded-control border p-2.5 [&_textarea]:min-h-0 [&_textarea]:text-sm">
              <div className="relative aspect-square overflow-hidden rounded-control bg-muted [&_img]:size-full [&_img]:object-cover"><Image src={t.backgroundImage} alt={t.name} width={600} height={600} unoptimized /></div>
              <div className="flex min-w-0 flex-col gap-0.5 [&_h3]:truncate [&_h3]:text-sm [&_h3]:font-semibold">
                <h3 title={t.name}>{t.name}</h3>
                <span className="truncate text-xs text-muted-foreground"><Badge className="mr-1.5 px-2 text-base">{t.overlay.shape === "circle" ? "Circle" : "Rectangle"}</Badge>{Object.keys(t.crops).join(" · ")}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="outline" fullWidth onClick={() => setEditing(t)}><Pencil size={15} />Edit</Button>
                <Button size="icon-sm" variant="outline" onClick={() => void remove(t)} aria-label={`Delete ${t.name}`} title="Delete"><Trash2 /></Button>
              </div>
            </article>
          ))}
        </div>
      ) : <div className="px-6 py-8 text-center text-muted-foreground [&_h3]:mb-1.5 [&_h3]:text-lg [&_h3]:font-medium [&_h3]:text-foreground [&_p]:mx-auto [&_p]:max-w-sm [&_p]:text-sm [&_svg]:mx-auto [&_svg]:mb-4 [&_svg]:text-primary"><h3>No templates yet</h3><p>{kind === "embroidery" ? "Upload a blank hoop, t-shirt, hoodie, tote or cap to start." : "Upload a blank hoop, frame or flat lay to start."}</p></div>}
    </Frame>
  );
}

// One ratio at a time, so each run gives one image per design (a different template each when random).
const OUTPUT_CHOICES = [
  { label: "Etsy 1:1", ratio: "1:1" }, { label: "Instagram 4:5", ratio: "4:5" }, { label: "Instagram 4:3", ratio: "4:3" },
  { label: "TikTok / Reels 9:16", ratio: "9:16" }, { label: "Pinterest 2:3", ratio: "2:3" }, { label: "Pinterest 9:16", ratio: "9:16" },
];
const RANDOM = "random";
// A charted pattern (placed as its stitched preview) or a design image placed as it is (embroidery).
export type MockupDesign = Pattern | { title: string; image: string };
const artSrc = (d: MockupDesign) => ("image" in d ? d.image : previewPng(d));
type Output = { design: MockupDesign; template: MockupTemplate; ratio: TemplateRatio; crop: Box; derived: boolean; warnings: string[]; blob: Blob; url: string };
// The "Template mockups" picker: designs + one ratio → one image per design, each in a template picked at random
// (none repeating within the last 10 picks while another is free; the history is shared with MCP) or in one chosen
// template. Each uses the template's stored crop for the ratio.
export function TemplateMockupPanel({ designs, disabled, templates, reload, kind = "cross-stitch", onError }: { designs: MockupDesign[]; disabled?: boolean; templates?: MockupTemplate[] | null; reload?: () => Promise<void>; kind?: TemplateKind; onError: (message: string) => void }) {
  const own = useTemplates(kind), list = templates !== undefined ? templates : own.templates, refresh = reload ?? own.reload;
  const [templateId, setTemplateId] = useState(RANDOM);
  const [choice, setChoice] = useState(OUTPUT_CHOICES[0].label);
  const [outputs, setOutputs] = useState<Output[]>([]);
  const [busy, setBusy] = useState(false);
  const ratio = OUTPUT_CHOICES.find(c => c.label === choice)!.ratio;
  const chosen = templateId === RANDOM ? undefined : list?.find(t => t.id === templateId);
  const shown = useRef<Output[]>([]);
  useEffect(() => () => shown.current.forEach(o => URL.revokeObjectURL(o.url)), []);

  async function generate() {
    if (!designs.length || !list?.length) return;
    setBusy(true);
    try {
      const picked = chosen ? designs.map(() => chosen) : (await templatesApi<{ templates: MockupTemplate[] }>("POST", { count: designs.length, kind }, "/pick")).templates;
      const backgrounds = new Map<string, Promise<HTMLImageElement>>(), next: Output[] = [];
      for (const [i, design] of designs.entries()) {
        const template = picked[i];
        if (!backgrounds.has(template.id)) backgrounds.set(template.id, loadImg(template.backgroundImage));
        const [background, art] = await Promise.all([backgrounds.get(template.id)!, loadImg(artSrc(design))]);
        const { crop, derived } = cropFor(template, ratio), { width, height } = outputSize(template, ratio);
        const blob = await canvasJpeg(renderTemplateMockup(background, art, template, crop, width, height));
        next.push({ design, template, ratio, crop, derived, warnings: safeZoneWarnings(template, ratio, crop), blob, url: URL.createObjectURL(blob) });
      }
      shown.current.forEach(o => URL.revokeObjectURL(o.url));
      shown.current = next;
      setOutputs(next);
    } catch (e) { onError(e instanceof Error ? e.message : "Could not create the template mockups."); }
    finally { setBusy(false); }
  }
  async function saveCrop(o: Output) {
    try { await templatesApi("PATCH", { templateId: o.template.id, crops: { [o.ratio]: o.crop } }); await refresh(); setOutputs(old => old.map(x => (x.template.id === o.template.id && x.ratio === o.ratio ? { ...x, derived: false } : x))); }
    catch (e) { onError(e instanceof Error ? e.message : "The crop could not be saved."); }
  }
  const name = (o: Output) => `${safeFilename(o.design.title)}-${o.template.id}-${o.ratio.replace(":", "x")}.jpg`;
  // One folder per design inside one zip.
  async function downloadAll() {
    const files = await Promise.all(outputs.map(async (o, i) => ({ name: `${String(i + 1).padStart(2, "0")}-${safeFilename(o.design.title)}/${name(o)}`, data: new Uint8Array(await o.blob.arrayBuffer()) })));
    downloadBlob(zipFiles(files), `template-mockups-${ratio.replace(":", "x")}.zip`);
  }
  if (list && !list.length) return <p className="text-sm font-normal text-muted-foreground">Template mockups: no templates yet. Upload one on the <a className="underline" href={kind === "embroidery" ? "/embroidery" : "/templates?tab=mockups"}>{kind === "embroidery" ? "Embroidery mockups" : "Listing photos"}</a> page.</p>;
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-2 text-base font-medium">
        Template mockups
        <Select value={templateId} disabled={disabled || !list} onChange={e => { setTemplateId(e.target.value); setOutputs([]); }}>
          <option value={RANDOM}>Random template{designs.length > 1 ? " (a different one per design)" : ""}</option>
          {list?.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
      </label>
      <label className="flex flex-col gap-2 text-base font-medium">
        Size
        <Select value={choice} disabled={disabled} onChange={e => setChoice(e.target.value)}>
          {OUTPUT_CHOICES.map(c => <option key={c.label} value={c.label}>{c.label}</option>)}
        </Select>
      </label>
      <Button variant="outline" fullWidth disabled={disabled || busy || !designs.length || !list?.length} onClick={() => void generate()}>{busy ? <LoaderCircle className="animate-spin" /> : <Sparkles />}Generate {designs.length || ""} {designs.length === 1 ? "mockup" : "mockups"}</Button>
      {outputs.length ? <>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,160px),1fr))] gap-3 [&_figure]:flex [&_figure]:flex-col [&_figure]:gap-1.5 [&_img]:h-auto [&_img]:w-full [&_img]:rounded-sm [&_img]:border [&_figcaption]:flex [&_figcaption]:flex-wrap [&_figcaption]:items-center [&_figcaption]:gap-1.5 [&_figcaption]:text-sm [&_figcaption]:font-medium">
          {outputs.map(o => (
            <figure key={o.url}>
              <Image src={o.url} alt={`${o.design.title} in ${o.template.name}, ${o.ratio}`} width={360} height={360} unoptimized />
              <figcaption>
                <span className="w-full truncate" title={`${o.design.title} · ${o.template.name}`}>{o.design.title} · {o.template.name}</span>
                {o.derived ? <Badge variant="secondary">Derived crop</Badge> : null}
                {o.warnings.map(w => <span key={w} className="text-sm font-normal text-muted-foreground">⚠ {w}</span>)}
                {o.derived ? <Button size="sm" variant="outline" onClick={() => void saveCrop(o)}><Save size={15} />Save this crop for {o.ratio}</Button> : null}
                <Button size="sm" variant="ghost" onClick={() => downloadBlob(o.blob, name(o))}><Download size={15} />JPG</Button>
              </figcaption>
            </figure>
          ))}
        </div>
        <Button fullWidth onClick={() => void downloadAll()}><Download />Download all ({outputs.length}, zip)</Button>
      </> : null}
    </div>
  );
}
