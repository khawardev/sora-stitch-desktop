"use client";
import { useEffect, useRef, useState } from "react";
import { PencilRuler } from "@/components/ui/icons";
import { Close as X, Download, NavBundles, Redo, Refresh, Spinner, Trash, Undo } from "@/components/ui/icons";
import { AutoImages, autoCoverFile, autoSquareFiles } from "@/components/cover-panel";
import { StitchedThumb, designName, patternId, stitchedPreview } from "@/components/kdp-studio";
import { keywordLibrary, loadSavedKeywords } from "@/components/seo-panel";
import { Studio } from "@/components/studio";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Input } from "@/components/ui/input";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { SideHandles, sideColumns, sideProps, useSidePanels } from "@/components/ui/side-panels";
import { Alert } from "@/components/ui/status-alert";
import { Textarea } from "@/components/ui/textarea";
import { Hint, ToolDisclosure, ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { jsonBody } from "@/lib/api-client";
import { deleteBrowserArtwork, getBrowserArtwork } from "@/lib/artwork-browser";
import { brand, writesSeo } from "@/lib/brand";
import { needsName } from "@/lib/tapestry-seo";
import { BUNDLE_DEFAULTS, BUNDLE_SIZES, DEFAULT_PATTERN_NAME, ETSY_MAX_FILES, ORDER_DEFAULTS, bundleConversion, bundleSize, countCover, coverHeading, customSize, loadBundle, movePhoto, photoRatio, saveBundle, shownCount, splitDeliverables, typedHeading, uniqueSlugs, withCover, withDisplay, type BundleDesign, type BundleKey, type BundleProject, type BundleSettings } from "@/lib/bundle-pattern";
import { bundleFactsFor } from "@/lib/bundle-seo";
import { loadCanvasFonts } from "@/lib/canvas-fonts";
import { convertAsync } from "@/lib/convert-async";
import { downloadBlob, downloadFolder, jpegDataUrl, loadImage, readFile } from "@/lib/image";
import { patternStats, safeFilename, trimPattern, validatePattern } from "@/lib/pattern";
import { DEFAULT_PDF_SETTINGS } from "@/lib/pdf-settings";
import { previewPng } from "@/lib/render";
import { seoText, type SeoResult } from "@/lib/seo";
import { renderTapestryHero } from "@/lib/tapestry-listing";
import { EDITOR_SETTINGS, type Pattern } from "@/lib/types";
import { zipFiles, type ZipEntry } from "@/lib/zip";

// Cross stitch bundle: many artworks → many patterns, sold as one listing. Download the previews, make AI photos from
// them elsewhere, upload those, then package: buyer zips (each under Etsy's 20 MB) and a listing folder of images.
const COLOURS = [6, 8, 12, 16, 24, 32, 46];
const DEFAULTS: BundleSettings = BUNDLE_DEFAULTS;
const EMPTY: BundleProject = { name: "", defaults: DEFAULTS, designs: [], cover: null, photos: [] };
const EMPTY_ORDER: BundleProject = { ...EMPTY, defaults: ORDER_DEFAULTS };
// The several-designs listing the single pattern editor used to hold; it moves here the first time this page opens.
const OLD_LISTING_KEY = "little-stitch-listing-v1", PENDING_KEY = "sorastitch-pending-listing";
const message = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";
const blobSource = (blob: Blob) => readFile(new File([blob], "artwork.png", { type: blob.type || "image/png" }));
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const openImage = async (src: string) => { const img = new Image(); img.src = src; await img.decode(); return img; };
const jpegBlob = (c: HTMLCanvasElement) => new Promise<Blob>((ok, fail) => c.toBlob(b => b ? ok(b) : fail(new Error("Could not make the image.")), "image/jpeg", 0.92));

async function makePattern(d: BundleDesign) {
  const pixels = await loadImage(d.src), editorSettings = bundleConversion(pixels, d.settings);
  return { editorSettings, pattern: withDisplay(await convertAsync(pixels, editorSettings, d.title), d.settings) };
}
// Artwork opened from Ideas or Matching sets, and the old editor listing, as bundle designs.
async function readPending(): Promise<BundleDesign[]> {
  const raw = sessionStorage.getItem(PENDING_KEY);
  if (!raw) return [];
  sessionStorage.removeItem(PENDING_KEY);
  const list = JSON.parse(raw), designs: BundleDesign[] = [];
  for (const a of Array.isArray(list) ? list : []) {
    let blob: Blob | undefined;
    if (typeof a.browserId === "string") blob = (await getBrowserArtwork(a.browserId))?.blob;
    else if (typeof a.url === "string" && /^\/api\/artwork\/[a-f0-9-]{36}$/.test(a.url)) blob = await fetch(a.url).then(r => r.ok ? r.blob() : undefined);
    if (!blob) continue;
    const settings = a.mini === true ? { ...DEFAULTS, width: Math.max(12, Math.min(150, Number(a.width) || 40)), colors: Math.max(2, Math.min(30, Number(a.colors) || 8)) } : { ...DEFAULTS };
    designs.push({ id: crypto.randomUUID(), src: await blobSource(blob), title: String(a.title || "New design").slice(0, 60), named: Boolean(a.title), settings, status: "queued" });
  }
  if (!designs.length) throw new Error("These artworks are no longer in this browser. Upload your downloaded PNGs instead.");
  return designs;
}
async function readOldListing(): Promise<{ name: string; designs: BundleDesign[] } | null> {
  const old = JSON.parse(localStorage.getItem(OLD_LISTING_KEY) || "null");
  if (!Array.isArray(old?.items) || !old.items.length) return null;
  const designs: BundleDesign[] = [];
  for (const item of old.items) {
    const pattern = validatePattern(item.pattern), art = await getBrowserArtwork(`listing-source-${item.id}`).catch(() => undefined);
    designs.push({ id: String(item.id), src: art ? await blobSource(art.blob) : previewPng(pattern), title: pattern.title, named: true, settings: { ...DEFAULTS }, status: "done", pattern, edited: true });
  }
  return { name: String(old.title || ""), designs };
}
const randomOf = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
async function post(url: string, body: unknown) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: await jsonBody(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "The request failed. Please retry.");
  return data;
}

const inchesText = (width: number, height: number) => `${+width.toFixed(2)} × ${+height.toFixed(2)} in`;
// The size a design was given in the editor, when it is no longer the one picked on its card.
function editedSize(d: BundleDesign) {
  if (!d.edited || !d.pattern) return undefined;
  const s = patternStats(d.pattern), width = +s.chartInchesWidth.toFixed(2), height = +s.chartInchesHeight.toFixed(2), picked = bundleSize(d.settings.size);
  return Math.abs(width - picked.width) > 0.1 || Math.abs(height - picked.height) > 0.1 ? { width, height } : undefined;
}
function sizeLine(p: Pattern) {
  const s = patternStats(p);
  return `${inchesText(s.chartInchesWidth, s.chartInchesHeight)} on ${p.fabricCount} count · ${s.chartWidth} × ${s.chartHeight} stitches · ${s.usedColors} colours`;
}

// A finished size: a preset or any width × height. `inherit` adds a first choice that follows the page's size (value "").
// `edited`: the design was resized in the editor, so its real size is shown until another one is picked.
function SizeSelect({ value, inherit, edited, disabled, label, onChange }: { value: string; inherit?: string; edited?: { width: number; height: number }; disabled: boolean; label: string; onChange: (size: string) => void }) {
  const custom = !edited && value.startsWith("custom-"), { width, height } = edited ?? bundleSize(value || inherit || "");
  const commit = (w: number, h: number) => {
    const inches = (n: number, old: number) => n > 0 ? Math.max(1, Math.min(80, Math.round(n * 100) / 100)) : old;
    onChange(customSize(inches(w, width), inches(h, height)));
  };
  return <>
    <Select aria-label={label} value={edited ? "edited" : custom ? "custom" : value} disabled={disabled} onChange={e => e.target.value === "custom" ? commit(width, height) : onChange(e.target.value)}>
      {edited ? <option value="edited">{inchesText(width, height)} · edited</option> : null}
      {inherit ? <option value="">Same as all · {bundleSize(inherit).label}</option> : null}
      {BUNDLE_SIZES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
      <option value="custom">Custom size…</option>
    </Select>
    {custom ? <div className="grid grid-cols-2 gap-2">
      {(["Width", "Height"] as const).map(side => <label key={side} className="grid gap-1 text-sm">{side} (in)
        <Input key={value} type="number" min={1} max={80} step={0.25} disabled={disabled} defaultValue={side === "Width" ? width : height} aria-label={`${label}: ${side.toLowerCase()} in inches`}
          onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
          onBlur={e => { const n = Number(e.target.value); if (n !== (side === "Width" ? width : height)) commit(side === "Width" ? n : width, side === "Height" ? n : height); }} />
      </label>)}
    </div> : null}
  </>;
}

// `custom`: the Custom orders page. Same designs and settings, but the only output is a folder of each design's colour PDF.
export function BundlePatternStudio({ custom = false }: { custom?: boolean }) {
  const storeKey: BundleKey = custom ? "cross-stitch-custom-order" : "cross-stitch-bundle";
  const [project, setProject] = useState<BundleProject>(custom ? EMPTY_ORDER : EMPTY), { name, defaults, designs, cover, photos } = project;
  const [loaded, setLoaded] = useState(false), [editing, setEditing] = useState<string | null>(null);
  const [past, setPast] = useState<BundleProject[]>([]), [future, setFuture] = useState<BundleProject[]>([]);
  const [step, setStep] = useState(""), [error, setError] = useState(""), [done, setDone] = useState("");
  const [rendered, setRendered] = useState<{ cover: string; photos: Record<string, string> }>({ cover: "", photos: {} });
  const [redraw, setRedraw] = useState(0);
  // Places in the photo order (0 = cover) while one is dragged.
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  // The latest project, for async work that finishes after more edits.
  const live = useRef(project), started = useRef(false), saved = useRef<BundleProject | null>(null), converting = useRef(false);
  const update = (change: (p: BundleProject) => BundleProject) => {
    const before = live.current, changed = change(before), was = shownCount(before);
    // A new cover photo is counted again.
    const next = changed.cover !== before.cover && changed.coverCount === before.coverCount ? { ...changed, coverCount: undefined } : changed, count = shownCount(next);
    live.current = next.coverText && count !== was ? { ...next, coverText: countCover(next.coverText, count, was) } : next;
    setProject(live.current);
  };
  const patch = (id: string, d: Partial<BundleDesign>) => update(p => ({ ...p, designs: p.designs.map(x => x.id === id ? { ...x, ...d } : x) }));
  const busy = Boolean(step), pending = designs.some(d => d.status === "queued");
  const panels = useSidePanels("sora:panels:bundle");

  useEffect(() => {
    // Once per page visit, even when React runs effects twice in development: the hand-off is read only once.
    if (started.current) return;
    started.current = true;
    void (async () => {
      let stored: BundleProject | undefined;
      try { stored = await loadBundle(storeKey); }
      // Not marked loaded, so an unreadable bundle is never saved over with an empty one.
      catch (e) { setError(`Your saved bundle could not be opened: ${message(e)} Reload to try again.`); return; }
      if (stored) { live.current = withCover(stored); setProject(live.current); } // not update(): a typed number stays
      // Designs sent from other pages, and the old listing, belong to the bundle.
      if (!custom) try {
        const old = await readOldListing();
        if (old) {
          update(p => ({ ...p, name: p.name || old.name, designs: [...p.designs, ...old.designs.filter(d => !p.designs.some(x => x.id === d.id))] }));
          await saveBundle(live.current, storeKey);
          localStorage.removeItem(OLD_LISTING_KEY);
          old.designs.forEach(d => void deleteBrowserArtwork(`listing-source-${d.id}`).catch(() => {}));
        }
      } catch (e) { setError(`The designs from your earlier listing could not be moved here: ${message(e)}`); }
      if (!custom) try { const incoming = await readPending(); if (incoming.length) update(p => ({ ...p, designs: [...p.designs, ...incoming] })); }
      catch (e) { setError(message(e)); }
      saved.current = stored ?? null;
      setLoaded(true);
    })();
  }, [custom, storeKey]);
  // Autosave, debounced (the project holds every image), and once more when leaving the page.
  useEffect(() => {
    if (!loaded || saved.current === project) return;
    const timer = setTimeout(() => {
      saveBundle(project, storeKey).then(() => { saved.current = project; }, e => setError(`Not saved in this browser: ${message(e)}`));
    }, editing ? 3000 : 500);
    return () => clearTimeout(timer);
  }, [loaded, project, editing, storeKey]);
  useEffect(() => {
    if (!loaded) return;
    return () => { if (saved.current !== live.current) void saveBundle(live.current, storeKey).catch(() => {}); };
  }, [loaded, storeKey]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (busy || (loaded && saved.current !== live.current)) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, loaded]);

  // One conversion at a time (convertAsync cancels one still running). A design whose settings changed meanwhile stays queued.
  useEffect(() => {
    const d = designs.find(x => x.status === "queued");
    if (!loaded || converting.current || !d) return;
    converting.current = true;
    void makePattern(d).then(made => ({ ...made, status: "done" as const, error: undefined }), e => ({ status: "error" as const, error: message(e) })).then(result => {
      converting.current = false;
      update(p => ({ ...p, designs: p.designs.map(x => x.id === d.id && x.settings === d.settings ? { ...x, ...result } : x) }));
    });
  }, [loaded, designs]);

  // No designs yet: the cover's number comes from its photo. A failed count is tried again on the next visit.
  const uncounted = loaded && !custom && !designs.length && project.coverCount === undefined ? cover : null, counted = useRef<string | null>(null);
  useEffect(() => {
    if (!uncounted || counted.current === uncounted) return;
    counted.current = uncounted;
    void jpegDataUrl(uncounted, 1024).then(image => post("/api/bundle/count", { image })).then(({ count }) => {
      if (live.current.cover === uncounted) update(p => ({ ...p, coverCount: count }));
    }).catch(() => {});
  }, [uncounted]);

  // The uploaded photos as they will look in the listing folder.
  const wordsFor = (p: BundleProject) => p.coverText ?? coverHeading(shownCount(p), p.name, p.designs.flatMap(d => d.pattern ?? []));
  const shop = brand().name, coverWords = wordsFor(project), heading = typedHeading(coverWords);
  // The heading comes from the live project: packaging may have just named the bundle.
  const listingPhoto = async (src: string, isCover: boolean, size = 2000) => { await loadCanvasFonts(); const img = await openImage(src); return renderTapestryHero(null, img, size, !isCover, shop, typedHeading(wordsFor(live.current)), 4 / 3, photoRatio(img.naturalWidth, img.naturalHeight), isCover); };
  useEffect(() => {
    let on = true;
    // Waits for a pause in typing the cover text.
    const timer = setTimeout(() => void (async () => {
      const small = async (src: string, isCover: boolean) => (await listingPhoto(src, isCover, 500)).toDataURL("image/jpeg", 0.85);
      const next = { cover: cover ? await small(cover, true) : "", photos: Object.fromEntries(await Promise.all(photos.map(async p => [p.id, await small(p.src, false)]))) };
      if (on) setRendered(next);
    })().catch(e => { if (on) setError(message(e)); }), 250);
    return () => { on = false; clearTimeout(timer); };
    // listingPhoto only reads the heading and `shop`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cover, photos, heading, shop, redraw]);

  async function addDesigns(files: File[]) {
    setError("");
    for (const file of files) {
      try {
        const src = await readFile(file);
        update(p => ({ ...p, designs: [...p.designs, { id: crypto.randomUUID(), src, title: custom ? "" : designName(file.name, designs.length + 1), named: false, settings: p.defaults, status: "queued" }] }));
      } catch (e) { setError(`${file.name}: ${message(e)}`); }
    }
  }
  // Undo / redo for settings, rebuilds and editor changes: puts back the settings and each design's pattern together.
  // Names, and designs added or removed since, stay as they are now.
  function remember() { const now = live.current; setPast(p => [...p.slice(-49), now]); setFuture([]); }
  function restore(to: BundleProject) {
    update(p => ({ ...p, defaults: to.defaults, designs: p.designs.map(d => { const then = to.designs.find(x => x.id === d.id); return then ? { ...then, title: d.title, named: d.named } : d; }) }));
  }
  function undo() { const to = past.at(-1); if (!to || busy) return; setPast(past.slice(0, -1)); setFuture([...future, live.current]); restore(to); }
  function redo() { const to = future.at(-1); if (!to || busy) return; setFuture(future.slice(0, -1)); setPast([...past, live.current]); restore(to); }
  // Ctrl/Cmd Z undo, Shift or Y redo. Not while typing in a field, or while the pattern editor (its own undo) is open.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Browser autofill fires keydown without a key.
      const k = e.key?.toLowerCase();
      if (editing || !(e.metaKey || e.ctrlKey) || (k !== "z" && k !== "y") || (e.target as HTMLElement).closest("input:not([type=checkbox]),textarea")) return;
      e.preventDefault();
      if (k === "y" || e.shiftKey) redo(); else undo();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  // Applies to every design, hand-edited ones too. An unedited design gets only the changed setting, so matching sets
  // keep their own small size until a size is picked. With no change it brings just the edited designs in line.
  function changeDefaults(change: Partial<BundleSettings>) {
    const edits = designs.filter(d => d.edited).length;
    if (edits && !confirm(`This rebuilds ${edits === 1 ? "1 pattern" : `${edits} patterns`} you edited by hand, replacing those edits. Undo brings them back until you leave this page.`)) return;
    remember();
    const next = change.size ? { ...change, width: undefined } : change, only = !Object.keys(change).length;
    update(p => {
      const defaults = { ...p.defaults, ...next };
      return { ...p, defaults, designs: p.designs.map(d => only && !d.edited ? d : { ...d, edited: false, draft: undefined, status: "queued", settings: { ...d.settings, ...(d.edited ? defaults : next), ...d.own } }) };
    });
  }
  // A size or colour count for one design; undefined goes back to following the page's settings.
  function changeOwn(d: BundleDesign, change: NonNullable<BundleDesign["own"]>) {
    if (d.edited && !confirm("Rebuild this pattern with the new setting? Your manual edits to it will be replaced.")) return;
    remember();
    const own = { ...d.own, ...change };
    if (own.size === undefined) delete own.size;
    if (own.colors === undefined) delete own.colors;
    patch(d.id, { own, edited: false, draft: undefined, settings: { ...defaults, ...own }, status: "queued" });
  }
  function rebuild(d: BundleDesign) {
    if (d.edited && !confirm("Rebuild this pattern from its artwork with its settings? Your manual edits to it will be replaced.")) return;
    remember();
    patch(d.id, { edited: false, draft: undefined, settings: { ...defaults, ...d.own }, status: "queued" });
  }
  async function addPhotos(files: File[]) {
    setError("");
    for (const file of files) {
      try { const src = await readFile(file); await openImage(src); update(p => withCover({ ...p, photos: [...p.photos, { id: crypto.randomUUID(), src }] })); }
      catch (e) { setError(`${file.name}: ${message(e)}`); }
    }
  }
  const makeCover = (id: string) => update(p => {
    const photo = p.photos.find(x => x.id === id), old = p.cover;
    return photo && old ? { ...p, cover: photo.src, photos: p.photos.map(x => x.id === id ? { id: crypto.randomUUID(), src: old } : x) } : p;
  });
  const removePhoto = (id: string) => update(p => withCover(id === "cover" ? { ...p, cover: null } : { ...p, photos: p.photos.filter(x => x.id !== id) }));
  function reset() {
    if (confirm(`Start a new ${custom ? "order" : "bundle"}? This removes every design${custom ? " and edit" : ", edit and photo"} in this one.`)) { update(() => custom ? EMPTY_ORDER : EMPTY); setPast([]); setFuture([]); setDone(""); setError(""); }
  }

  // Lets React paint the step before the next synchronous render (PDFs, photos) blocks the page.
  const progress = (text: string) => { setStep(text); return new Promise(r => setTimeout(r, 0)); };
  async function run(work: () => Promise<void>) {
    setError(""); setDone("");
    try { await work(); } catch (e) { setError(message(e)); } finally { setStep(""); }
  }
  const smallPreview = (p: Pattern) => jpegDataUrl(stitchedPreview(p), 512, 0.82);
  // AI reads each design's stitches and names it; names typed by the user are kept.
  async function nameDesigns() {
    const list = live.current.designs.filter(d => d.pattern && !(d.named && d.title.trim()));
    for (const [i, d] of list.entries()) {
      await progress(`Naming pattern ${i + 1} of ${list.length}`);
      const { name: title } = await post("/api/pattern-name", { image: await smallPreview(d.pattern!) }).catch(e => {
        // Fable & Row works without an AI key: the design keeps its own name when it has a real one.
        const own = d.title.trim(), ai = writesSeo(shop);
        if (!ai && own && !needsName(own)) return { name: own };
        throw new Error(ai ? `Could not name “${d.title || `design ${i + 1}`}”: ${message(e)} Type its name instead.` : `Type a name for “${own || `design ${i + 1}`}”, then try again.`);
      });
      patch(d.id, { title, named: true });
    }
  }
  const finished = () => live.current.designs.map(d => ({ ...trimPattern(d.pattern!), title: d.title.trim() || DEFAULT_PATTERN_NAME }));
  const numbered = (title: string, i: number) => `${String(i + 1).padStart(2, "0")} ${title}`;
  async function downloadPreviews() {
    const files: ZipEntry[] = [], list = finished();
    for (const [i, p] of list.entries()) {
      await progress(`Preview ${i + 1} of ${list.length}`);
      files.push({ name: `${safeFilename(numbered(p.title, i))}.png`, data: await bytesOf(await (await fetch(previewPng(p))).blob()) });
    }
    await downloadFolder(files, `${safeFilename(live.current.name || "cross stitch bundle")}-previews`);
  }
  // Each pattern's PDFs, under the given file names.
  async function renderPdfs(list: Pattern[], names: string[], variants: readonly ("colour" | "bw")[] = ["colour", "bw"]) {
    const { createPatternPdf, pdfFilename } = await import("@/lib/pdf"), pdfs: ZipEntry[][] = [];
    for (const [i, p] of list.entries()) {
      const files: ZipEntry[] = [];
      for (const variant of variants) {
        await progress(`PDFs for pattern ${i + 1} of ${list.length}: ${variant === "bw" ? "black & white" : "colour"}`);
        const doc = createPatternPdf(p, { ...(p.pdfSettings ?? DEFAULT_PDF_SETTINGS), chartMode: variant }, { title: p.title });
        files.push({ name: pdfFilename({ title: names[i] }, variant), data: new Uint8Array(doc.output("arraybuffer")) });
      }
      pdfs.push(files);
    }
    return pdfs;
  }
  async function downloadPdfs() {
    const list = finished(), files = (await renderPdfs(list, uniqueSlugs(list.map(p => p.title)), ["colour"])).flat();
    // "/" and the like can't be in a folder name; a leading dot would hide it.
    const folder = live.current.name.replace(/[\\/:*?"<>|\x00-\x1f\s]+/g, " ").replace(/^[.\s]+|[.\s]+$/g, "") || "Custom order";
    await progress("Saving PDFs");
    const saved = await downloadFolder(files, folder);
    setDone(`${files.length} ${files.length === 1 ? "PDF" : "PDFs"} saved in “${saved}”.`);
  }
  // The cover and your other photos (or just one of them) at full size, named in Etsy order. Without a photo the cover is
  // drawn from the designs.
  async function photoFiles(only?: string) {
    const { listingPhotoName } = await import("@/lib/mockup"), files: ZipEntry[] = [];
    const mine = [...(live.current.cover ? [{ id: "cover", src: live.current.cover, isCover: true }] : []), ...live.current.photos.map(p => ({ ...p, isCover: false }))];
    if (!live.current.cover) { await progress("Cover"); files.push(await autoCoverFile(finished(), live.current.name, shop)); }
    for (const [i, photo] of mine.entries()) {
      if (only && photo.id !== only) continue;
      await progress(`Your photo ${i + 1} of ${mine.length}`);
      files.push({ name: `${listingPhotoName(photo.isCover ? 1 : i + (live.current.cover ? 1 : 2), photo.isCover ? "cover" : "photo")}.jpg`, data: await bytesOf(await jpegBlob(await listingPhoto(photo.src, photo.isCover))) });
    }
    return files;
  }
  async function downloadPhotos() {
    await downloadFolder(await photoFiles(), `${safeFilename(live.current.name || "cross stitch bundle")}-cover-images`);
  }
  async function downloadPhoto(id: string) {
    const [file] = await photoFiles(id);
    downloadBlob(new Blob([file.data as Uint8Array<ArrayBuffer>], { type: "image/jpeg" }), `${safeFilename(live.current.name || "cross stitch bundle")}-${file.name}`);
  }
  async function packageAll() {
    await nameDesigns();
    const list = finished(), titles = list.map(p => p.title).join("|"), { name: savedName, autoNameFor } = live.current;
    // An AI name written for other designs is replaced; a typed one is kept.
    const brief = { title: autoNameFor === undefined || autoNameFor === titles ? savedName.trim() : "", count: 1, layouts: [], headline: "", notes: "",
      designs: list.map(p => { const s = patternStats(p); return { name: p.title, text: `${s.chartWidth} x ${s.chartHeight} stitches, ${s.usedColors} DMC colours, ${s.chartInchesWidth.toFixed(1)} x ${s.chartInchesHeight.toFixed(1)} inches on ${p.fabricCount} count` }; }) };
    if (!brief.title) {
      await progress("Naming the bundle");
      brief.title = (await post("/api/bundle/name", brief).catch(e => { throw writesSeo(shop) ? e : new Error("Type a bundle name, then package again."); })).name;
      update(p => ({ ...p, name: brief.title, autoNameFor: titles }));
    }
    // Written while the files render. The zips and photos are still worth having without it.
    const seo = !writesSeo(shop) ? null : Promise.all(list.map(smallPreview)).then(previews => post("/api/bundle/seo", { ...brief, previews, facts: bundleFactsFor(list), aiMockups: Boolean(live.current.cover), keywords: keywordLibrary(loadSavedKeywords()) }) as Promise<SeoResult>)
      .then(result => ({ text: seoText(result), problem: "" }), e => ({ text: "", problem: message(e) }));
    const { LISTING_PHOTO_ORDER, listingPhotoName, mockupJpeg, renderMockup } = await import("@/lib/mockup");
    const slug = safeFilename(brief.title), listing = `${slug}-listing`, files: ZipEntry[] = [];
    const zips = splitDeliverables(await renderPdfs(list, list.map((p, i) => numbered(p.title, i))));
    for (const [i, entries] of zips.entries()) files.push({ name: `${slug}-order-download/${slug}-part-${i + 1}-of-${zips.length}.zip`, data: await bytesOf(zipFiles(entries)) });
    // Listing images in Etsy order: the cover, your other photos, the 1:1 images of every pattern, then the infographics of one pattern picked at random.
    const mine = await photoFiles();
    files.push(...mine.map(f => ({ ...f, name: `${listing}/${f.name}` })));
    await progress("1:1 images");
    const squares = await autoSquareFiles(list, live.current.name, shop, live.current.photos.length + 2);
    files.push(...squares.map(f => ({ ...f, name: `${listing}/${f.name}` })));
    const sample = randomOf(list), first = live.current.photos.length + 2 + squares.length;
    for (const [i, scene] of LISTING_PHOTO_ORDER.bundle.entries()) {
      await progress(`Infographic ${i + 1} of ${LISTING_PHOTO_ORDER.bundle.length}`);
      files.push({ name: `${listing}/${listingPhotoName(first + i, scene)}.jpg`, data: await bytesOf(await mockupJpeg(sample, scene, 2000, s => renderMockup(sample, scene, s, { bundle: true }))) });
    }
    // The stitch video last, numbered after the images. The rest is still worth having without it.
    let videoProblem = "";
    try {
      const { createStitchVideo } = await import("@/lib/stitch-video"), { blob, extension } = await createStitchVideo(list, brief.title, m => void progress(m.replace(/…$/, "")));
      files.push({ name: `${listing}/${listingPhotoName(first + LISTING_PHOTO_ORDER.bundle.length, "video")}.${extension}`, data: await bytesOf(blob) });
    } catch (e) { videoProblem = message(e); }
    if (seo) await progress("Writing Etsy SEO");
    const { text, problem } = await seo ?? { text: "", problem: "" };
    if (text) files.push({ name: `${slug}-etsy-seo.txt`, data: new TextEncoder().encode(text) });
    await progress("Saving files");
    await downloadFolder(files, `${slug}`);
    const largest = Math.max(...files.filter(f => f.name.endsWith(".zip")).map(f => f.data.length));
    setDone([
      `Package ready: ${list.length * 2} PDFs in ${zips.length} zips (largest ${(largest / 1e6).toFixed(1)} MB) in ${slug}-order-download, and ${mine.length + squares.length + LISTING_PHOTO_ORDER.bundle.length} images${videoProblem ? "" : " and the stitch video"} in ${listing}. Infographics show “${sample.title}”.`,
      zips.length > ETSY_MAX_FILES ? `Etsy takes ${ETSY_MAX_FILES} files per listing, so ${zips.length} zips won't fit: use fewer or smaller designs.` : "",
      videoProblem ? `The video was left out: ${videoProblem}` : "",
      problem ? `Etsy SEO was left out: ${problem}` : "",
    ].filter(Boolean).join(" "));
  }

  // A failed design may still hold its pattern from before the settings changed, so it blocks the downloads.
  const current = designs.find(d => d.id === editing), failed = designs.some(d => d.status === "error"), complete = !pending && !failed && !busy;
  if (!loaded) return <div className="p-8">{error ? <Alert variant="error">{error}</Alert> : <p role="status">Loading saved bundle…</p>}</div>;
  return <>
    <div hidden={Boolean(current?.pattern)} className="lg:h-full">
      <ToolLayout columns="three" fill className={sideColumns(panels)}>
        <ToolSidebar {...sideProps(panels, "left")} aria-label="Designs and settings">
          <ToolPanel title="Add designs" meta={<Button variant="ghost" size="sm" disabled={busy || (!designs.length && !cover)} onClick={reset}><Refresh />{custom ? "New order" : "New bundle"}</Button>}>
            <ImageDropzone square id="bundle-artwork" label="Upload designs" replaceLabel="Upload designs" hint="One artwork per pattern · PNG, JPG, WebP or AVIF" disabled={busy} onFiles={f => void addDesigns(f)} />
          </ToolPanel>
          <ToolPanel title="Pattern settings" meta={<div className="flex gap-1">
            <Button size="icon-sm" variant="ghost" aria-label="Undo" title="Undo (Ctrl / Cmd Z)" disabled={busy || !past.length} onClick={undo}><Undo /></Button>
            <Button size="icon-sm" variant="ghost" aria-label="Redo" title="Redo (Shift Ctrl / Cmd Z)" disabled={busy || !future.length} onClick={redo}><Redo /></Button>
          </div>}>
            <div className="grid gap-1 text-base">Finished size on 14 count<SizeSelect label="Finished size" value={defaults.size} disabled={busy} onChange={size => changeDefaults({ size })} /></div>
            <label className="grid gap-1 text-base">Colours<Select value={defaults.colors} disabled={busy} onChange={e => changeDefaults({ colors: Number(e.target.value) })}>{COLOURS.map(c => <option key={c} value={c}>{c} DMC colours</option>)}</Select></label>
            <label className="grid gap-1 text-base">Image sampling<Select value={defaults.sampling ?? "auto"} disabled={busy} onChange={e => changeDefaults({ sampling: e.target.value as BundleSettings["sampling"] })}>
              <option value="auto">Automatic</option><option value="photo">Photograph</option><option value="artwork">Flat artwork / text</option>
            </Select></label>
            <label className="grid gap-1 text-base">Colour distance<Select value={defaults.colorDistance ?? "oklab"} disabled={busy} onChange={e => changeDefaults({ colorDistance: e.target.value as BundleSettings["colorDistance"] })}>
              <option value="oklab">OKLab (natural)</option><option value="ciede2000">CIEDE2000</option><option value="bt709">Euclidean (BT.709)</option><option value="rgb">Euclidean (RGB)</option>
            </Select></label>
            <label className="grid gap-1 text-base">Dithering style<Select value={defaults.dithering ?? "none"} disabled={busy} onChange={e => changeDefaults({ dithering: e.target.value as BundleSettings["dithering"] })}>
              <option value="none">None</option><option value="classic">Classic (Floyd-Steinberg)</option><option value="floyd-steinberg">Floyd-Steinberg (tuned)</option><option value="atkinson">Atkinson</option><option value="jarvis">Jarvis</option><option value="stucki">Stucki</option><option value="sierra">Sierra</option>
            </Select></label>
            <label className="flex items-center gap-2 text-base"><Checkbox disabled={busy} checked={Boolean(defaults.blends && defaults.blendStrands)} onCheckedChange={v => changeDefaults({ blends: v === true, blendStrands: v === true })} />Blend 2 threads (smoothest)</label>
            {designs.some(d => d.edited) ? <Button variant="outline" disabled={busy || pending} onClick={() => changeDefaults({})}><Refresh />Apply to edited designs</Button> : null}
            <Hint>Changes rebuild every pattern.{custom ? " A size or colour count picked on a design stays." : ""}</Hint>
          </ToolPanel>
        </ToolSidebar>
        <ToolWorkspace canvas aria-label={custom ? "Order designs" : "Bundle designs"}>
          <SideHandles panels={panels} />
          <div className="flex min-h-0 flex-1 flex-col gap-3 lg:overflow-y-auto">
          {error ? <Alert variant="error" onDismiss={() => setError("")}>{error}</Alert> : null}
          <ToolPanel title="Designs" meta={designs.length ? <><span role="status">{pending ? `Updating, ${designs.filter(d => d.status === "queued").length} left…` : `${designs.length} ${designs.length === 1 ? "pattern" : "patterns"}`}</span>{custom ? null : <Button size="sm" variant="ghost" disabled={busy || pending || !designs.some(d => d.pattern && !d.named)} onClick={() => void run(nameDesigns)} title="AI names each pattern from its design. Names you typed are kept."><PencilRuler />Name patterns</Button>}</> : null}>
            {designs.length ? <ul className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
              {designs.map((d, i) => <li key={d.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2.5 rounded-control border p-3">
                <div className="grid min-w-0 grid-cols-2 gap-2">
                  <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-muted" title="Your artwork">
                    {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded data URL, not an optimisable asset */}
                    <img src={d.src} alt="" loading="lazy" decoding="async" className="max-h-full max-w-full object-contain" />
                  </div>
                  <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-muted" title="Cross stitch preview">
                    {d.status === "queued" ? <Spinner className="animate-spin text-muted-foreground" /> : d.status === "error" ? <p className="p-2 text-center text-sm text-destructive">{d.error}</p> : d.pattern ? <StitchedThumb key={patternId(d.pattern)} pattern={d.pattern} /> : null}
                  </div>
                </div>
                <Input aria-label={`Name of pattern ${i + 1}`} placeholder={custom ? DEFAULT_PATTERN_NAME : undefined} value={d.title} maxLength={60} disabled={busy} onChange={e => patch(d.id, { title: e.target.value, named: Boolean(e.target.value.trim()) })} />
                {custom ? <>
                  <SizeSelect label={`Size of pattern ${i + 1}`} value={d.own?.size ?? ""} inherit={defaults.size} edited={editedSize(d)} disabled={busy} onChange={size => changeOwn(d, { size: size || undefined })} />
                  <Select aria-label={`Colours of pattern ${i + 1}`} value={d.own?.colors ?? ""} disabled={busy} onChange={e => changeOwn(d, { colors: Number(e.target.value) || undefined })}>
                    <option value="">Same as all · {defaults.colors} DMC colours</option>{COLOURS.map(c => <option key={c} value={c}>{c} DMC colours</option>)}
                  </Select>
                </> : null}
                {d.pattern ? <p className="text-sm text-muted-foreground tabular-nums">{custom ? sizeLine(d.pattern) : `${d.pattern.width} × ${d.pattern.height} stitches · ${patternStats(d.pattern).usedColors} colours`}{d.edited ? " · edited" : ""}</p> : null}
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="outline" className="min-w-0 flex-1" disabled={!d.pattern || pending || busy} onClick={() => setEditing(d.id)}><PencilRuler />Edit pattern</Button>
                  <Button size="icon-sm" variant="ghost" aria-label={`Download preview of ${d.title || `pattern ${i + 1}`}`} title="Download preview image" disabled={!d.pattern || busy} onClick={() => void run(async () => downloadBlob(await (await fetch(previewPng(d.pattern!))).blob(), `${safeFilename(d.title)}-preview.png`))}><Download /></Button>
                  {d.edited || d.status === "error" ? <Button size="icon-sm" variant="ghost" aria-label={`Rebuild ${d.title || `pattern ${i + 1}`}`} title="Rebuild from the artwork with its settings" disabled={busy} onClick={() => rebuild(d)}><Refresh /></Button> : null}
                  <Button size="icon-sm" variant="destructive-ghost" aria-label={`Remove ${d.title || `pattern ${i + 1}`}`} title="Remove" disabled={busy} onClick={() => { if (!d.edited || confirm(`Remove “${d.title || `pattern ${i + 1}`}” and your edits to it?`)) update(p => ({ ...p, designs: p.designs.filter(x => x.id !== d.id) })); }}><Trash /></Button>
                </div>
              </li>)}
            </ul> : <Hint>Your patterns appear here. Upload {custom ? "your customer's designs" : "at least 2 designs"} on the left.</Hint>}
          </ToolPanel>
          </div>
        </ToolWorkspace>
        <ToolSidebar {...sideProps(panels, "right")} aria-label="Preview and package">
          {custom ? <ToolPanel title="Customer files">
            <label className="grid gap-1 text-base">Order name<Input value={name} maxLength={100} disabled={busy} placeholder="Custom order" onChange={e => update(p => ({ ...p, name: e.target.value }))} /></label>
            <Button disabled={!complete || !designs.length} onClick={() => void run(downloadPdfs)}>{busy ? <Spinner className="animate-spin" /> : <Download />}Download PDFs</Button>
            {step ? <p className="text-sm font-semibold text-primary" role="status">{step}…</p> : done ? <Hint role="status">{done}</Hint>
              : <Hint>{!designs.length ? "Add a design first." : pending ? "Waiting for patterns to finish…" : failed ? "Rebuild or remove the designs that failed first." : "One folder with a colour PDF of each design. Nothing else."}</Hint>}
          </ToolPanel> : <><ToolPanel title="Preview & package">
            <Button variant="outline" disabled={!complete || !designs.length} onClick={() => void run(downloadPreviews)}><Download />Download previews</Button>
            <div className="grid gap-2">
              <span className="text-base font-medium">Hero mockup photos</span>
              <ImageDropzone compact id="bundle-photos" label="Upload your AI photos" replaceLabel="Upload your AI photos" hint="First becomes the 3:4 cover. Other 3:4 photos stay 3:4, the rest 1:1" disabled={busy} onFiles={f => void addPhotos(f)} />
            </div>
            <label className="grid gap-1 text-base">Bundle name<Input value={name} maxLength={140} disabled={busy} placeholder="Automatic when you package" onChange={e => update(p => ({ ...p, name: e.target.value, autoNameFor: undefined }))} /></label>
            <Button disabled={!complete || designs.length < 2} onClick={() => void run(packageAll)}>{busy ? <Spinner className="animate-spin" /> : <NavBundles />}Package bundle</Button>
            {step ? <p className="text-sm font-semibold text-primary" role="status">{step}…</p> : done ? <Hint role="status">{done}</Hint>
              : <Hint>{designs.length < 2 ? "Add at least 2 designs." : pending ? "Waiting for patterns to finish…" : failed ? "Rebuild or remove the designs that failed first." : `Names the bundle and patterns, makes a colour and a black & white PDF of each, splits them into zips under 20 MB, and adds your photos, infographics${writesSeo(shop) ? ", a stitch video and Etsy SEO" : " and a stitch video"}.`}</Hint>}
          </ToolPanel>
          {cover ? <ToolDisclosure open title="Hero photo previews">
            <label className="grid gap-1 text-base">Text on cover<Textarea className="uppercase" value={coverWords} maxLength={120} disabled={busy} onChange={e => update(p => ({ ...p, coverText: e.target.value }))}
              onBlur={() => update(p => p.coverText === undefined ? p : { ...p, coverText: p.coverText.trim() ? p.coverText : undefined })} /></label>
            <Hint>The number counts your designs, or the artworks in the cover photo while there are none. Type another to keep it. Clear the text to get the default back.</Hint>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => { setError(""); setRendered({ cover: "", photos: {} }); setRedraw(n => n + 1); }}><Refresh />Refresh previews</Button>
            <Hint>Drag photos to change their order. The first one is the cover.</Hint>
            <ul className="grid grid-cols-2 items-start gap-2">
              {[{ id: "cover", src: rendered.cover, label: "Cover 3:4" }, ...photos.map((p, i) => ({ id: p.id, src: rendered.photos[p.id] ?? "", label: `Photo ${i + 1}` }))].map((p, i) => <li key={p.id} className={`grid gap-1 rounded-control ${drag?.from === i ? "opacity-40" : drag?.over === i ? "outline-2 outline-primary" : ""}`}
                onDragOver={e => { if (!drag) return; e.preventDefault(); if (drag.over !== i) setDrag({ ...drag, over: i }); }}
                onDrop={e => { if (!drag) return; e.preventDefault(); setDrag(null); if (!busy) update(x => movePhoto(x, drag.from, i)); }}>
                <div className="relative cursor-grab rounded-control active:cursor-grabbing" draggable={!busy} role="group" tabIndex={0} aria-label={`${p.label}. Arrow keys change its place.`}
                  onDragStart={e => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", p.label); setDrag({ from: i, over: i }); }} onDragEnd={() => setDrag(null)}
                  onKeyDown={e => { const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!step || busy || e.target !== e.currentTarget) return; e.preventDefault(); update(x => movePhoto(x, i, i + step)); }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a canvas data URL, not an optimisable asset */}
                  {p.src ? <img src={p.src} alt={`${p.label} preview`} draggable={false} className="w-full rounded-control border border-border" /> : <div className="aspect-square animate-pulse rounded-control bg-muted" />}
                  <button type="button" aria-label={`Remove ${p.label}`} title="Remove" disabled={busy} onClick={() => removePhoto(p.id)}
                    className="absolute right-2 bottom-2 grid size-6 cursor-pointer place-items-center rounded-full bg-foreground text-background"><X size={13} /></button>
                </div>
                <div className="flex items-center justify-between gap-1">
                  {p.id === "cover" ? <span className="px-2 py-1 text-sm text-muted-foreground">Cover 3:4</span> : <Button size="sm" variant="ghost" aria-label={`Use ${p.label} as cover`} disabled={busy} onClick={() => makeCover(p.id)}>Use as cover</Button>}
                  <Button size="icon-sm" variant="ghost" aria-label={`Download ${p.label}`} title="Download JPG" disabled={busy} onClick={() => void run(() => downloadPhoto(p.id))}><Download /></Button>
                </div>
              </li>)}
            </ul>
            <Button variant="outline" disabled={busy} onClick={() => void run(downloadPhotos)}>{busy ? <Spinner className="animate-spin" /> : <Download />}Download cover images</Button>
          </ToolDisclosure> : null}
          {designs.length && complete ? <ToolPanel title="Cover & 1:1 images">
            <AutoImages designs={designs.flatMap(d => d.pattern ?? [])} title={name} shop={shop} photos={cover ? photos.length + 1 : 0} disabled={busy} onError={setError} />
          </ToolPanel> : null}</>}
        </ToolSidebar>
      </ToolLayout>
    </div>
    {current?.pattern ? <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-page" role="dialog" aria-modal="true" aria-label={`Edit ${current.title || "pattern"}`}>
      <Studio key={current.id} embed={{
        into: custom ? "order" : "bundle", pattern: { ...current.pattern, title: current.title }, source: current.src, edited: current.edited, draft: current.draft,
        settings: current.editorSettings ?? { ...EDITOR_SETTINGS, width: current.pattern.width, height: current.pattern.height, colors: patternStats(current.pattern).usedColors },
        onDraft: draft => patch(current.id, { draft }),
        onCancel: () => { patch(current.id, { draft: undefined }); setEditing(null); },
        onDone: (pattern, editorSettings, src) => {
          const title = pattern.title.trim().slice(0, 60);
          remember();
          patch(current.id, { draft: undefined, editorSettings, src, pattern, edited: true, ...(title && title !== current.title ? { title, named: true } : {}) });
          setEditing(null);
        },
      }} />
    </div> : null}
  </>;
}
