"use client";
import { Alert } from "@/components/ui/status-alert";
import { Disclosure } from "@/components/ui/disclosure";
import { ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Package, PencilRuler } from "@/components/ui/icons";
import { Close as X, Download, MagicWand as Wand2, Plus, Refresh as RotateCcw, Sparkles, Spinner as LoaderCircle, Trash as Trash2 } from "@/components/ui/icons";
import { ImageModelFields } from "@/components/image-model-picker";
import { StylePicker } from "@/components/style-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { deleteBrowserArtwork, getBrowserArtwork, saveBrowserArtwork } from "@/lib/artwork-browser";
import { MAX_SET, MIN_SET, PENDING_SET_KEY, setDesignScene, type BundleSetPlan } from "@/lib/bundle-designs";
import { loadCustomStyles } from "@/lib/custom-styles";
import { DESIGN_DIRECTIONS, isCustomStyleId, type CustomStyle, type StyleId } from "@/lib/design-inspiration";
import { DETAIL_LEVELS, SURPRISE, SEASONS } from "@/lib/idea-catalog";
import { downloadBlob } from "@/lib/image";
import { imageSettings } from "@/lib/image-model";
import { safeFilename } from "@/lib/pattern";
import { runPool } from "@/lib/run-pool";
import { zipFiles } from "@/lib/zip";
import { jsonBody, resultBlob } from "@/lib/api-client";

// Bundle designs: plan a matching set of mini designs for one seasonal bundle, then draw each as a PNG through the
// artwork pipeline. The set opens in the pattern editor as one listing (to make the colour PDFs) or goes straight to
// the Bundles page. The plan and the finished PNGs are kept in this browser.
type Status = "idle" | "queued" | "working" | "done" | "error";
type Item = { id: string; title: string; prompt: string; status: Status; browserId?: string; url?: string; error?: string };
type Saved = { theme: string; idea: string; niche: string; count: number; style: StyleId; detail: number; width: number; colors: number; name: string; look: string; items: Omit<Item, "url" | "status">[] };
const KEY = "sorastitch-bundle-designs-v1";
const CONCURRENCY = 3;
const WIDTHS = [20, 25, 30, 40, 50, 60, 80];
const COLOURS = [4, 6, 8, 10, 12, 16, 20];
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const newId = () => crypto.randomUUID();

// A request cut short by Stop: not an error to show.
const stopped = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

async function post(url: string, body: unknown, signal?: AbortSignal) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: await jsonBody(body), signal });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "The request failed. Please retry.");
  return response;
}

export function BundleDesignsStudio() {
  const router = useRouter();
  const [theme, setTheme] = useState(SURPRISE);
  const [idea, setIdea] = useState("");
  const [niche, setNiche] = useState("");
  const [count, setCount] = useState(6);
  const [style, setStyle] = useState<StyleId>("mixed");
  const [customStyles, setCustomStyles] = useState<CustomStyle[]>([]);
  const [detail, setDetail] = useState(2);
  const [width, setWidth] = useState(40);
  const [colors, setColors] = useState(8);
  const [name, setName] = useState("");
  const [look, setLook] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [planning, setPlanning] = useState(false);
  const [restored, setRestored] = useState(false);
  const [error, setError] = useState("");
  const urls = useRef(new Set<string>());
  // Stop aborts every drawing in flight and the queue behind it; a fresh controller serves the next run.
  const abort = useRef(new AbortController());
  const drawing = items.some(i => i.status === "queued" || i.status === "working");
  const working = planning || drawing;

  // Restore the last set, with its finished PNGs from the browser's artwork store.
  useEffect(() => {
    let cancelled = false;
    const created = urls.current;
    void (async () => {
      await null;
      setCustomStyles(loadCustomStyles());
      try {
        const saved: Saved | null = JSON.parse(localStorage.getItem(KEY) || "null");
        if (saved && Array.isArray(saved.items)) {
          setTheme(saved.theme); setIdea(saved.idea); setNiche(saved.niche); setCount(saved.count); setStyle(saved.style);
          setDetail(saved.detail); setWidth(saved.width); setColors(saved.colors); setName(saved.name); setLook(saved.look);
          const restoredItems = await Promise.all(saved.items.map(async (item): Promise<Item> => {
            const blob = item.browserId ? (await getBrowserArtwork(item.browserId).catch(() => undefined))?.blob : undefined;
            if (!blob) return { ...item, browserId: undefined, status: "idle" };
            const url = URL.createObjectURL(blob);
            created.add(url);
            return { ...item, url, status: "done" };
          }));
          if (!cancelled) setItems(restoredItems);
        }
      } catch { /* a broken draft should not block the page */ }
      if (!cancelled) setRestored(true);
    })();
    return () => { cancelled = true; created.forEach(url => URL.revokeObjectURL(url)); };
  }, []);
  useEffect(() => {
    if (!restored) return;
    const saved: Saved = { theme, idea, niche, count, style, detail, width, colors, name, look, items: items.map(({ id, title, prompt, browserId }) => ({ id, title, prompt, browserId })) };
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* drafts are a convenience */ }
  }, [restored, theme, idea, niche, count, style, detail, width, colors, name, look, items]);
  useEffect(() => {
    if (!working) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [working]);

  const custom = isCustomStyleId(style) ? customStyles.find(s => s.id === style) : undefined;
  const settings = () => ({ theme, niche: niche.trim(), count: 1, width, colors, detail, inspiration: custom ? style : isCustomStyleId(style) ? "cute-cozy" : style, ...(custom ? { customStyle: { label: custom.label, guidance: custom.guidance, style: custom.style, rules: custom.rules } } : {}) });
  const patch = (id: string, next: Partial<Item>) => setItems(old => old.map(i => (i.id === id ? { ...i, ...next } : i)));

  async function plan() {
    setError("");
    setPlanning(true);
    try {
      const result: BundleSetPlan = await (await post("/api/bundle-designs", { settings: settings(), count, idea: idea.trim() })).json();
      await clear();
      setName(result.name); setLook(result.look);
      setItems(result.designs.map(d => ({ id: newId(), ...d, status: "idle" })));
    } catch (e) { setError(message(e, "The bundle could not be planned.")); }
    finally { setPlanning(false); }
  }
  async function draw(item: Item, index: number, total: number, signal: AbortSignal) {
    if (signal.aborted) return;
    patch(item.id, { status: "working", error: undefined });
    try {
      const response = await post("/api/artwork", { prompt: setDesignScene({ name: name || "Mini bundle", look }, item, index, total), title: item.title, settings: settings(), image: imageSettings() }, signal);
      const blob = await resultBlob(response), browserId = `bundle-set-${newId()}`;
      await saveBrowserArtwork({ id: browserId, blob, title: item.title, width, colors, mini: true, createdAt: new Date().toISOString() }).catch(() => {});
      const url = URL.createObjectURL(blob);
      urls.current.add(url);
      setItems(old => old.map(i => {
        if (i.id !== item.id) return i;
        if (i.url) { URL.revokeObjectURL(i.url); urls.current.delete(i.url); }
        if (i.browserId) void deleteBrowserArtwork(i.browserId).catch(() => {});
        return { ...i, status: "done", url, browserId };
      }));
    } catch (e) {
      if (stopped(e)) setItems(old => old.map(i => (i.id === item.id ? { ...i, status: i.url ? "done" : "idle" } : i)));
      else patch(item.id, { status: "error", error: message(e, "Generation failed.") });
    }
  }
  // A design waiting in the queue goes back to how it was before; one being drawn is cancelled in draw().
  function stop() {
    abort.current.abort();
    abort.current = new AbortController();
    setItems(old => old.map(i => (i.status === "queued" ? { ...i, status: i.url ? "done" : "idle" } : i)));
  }
  async function create(list: Item[]) {
    if (!list.length) return;
    setError("");
    list.forEach(i => patch(i.id, { status: "queued", error: undefined }));
    const { signal } = abort.current;
    await runPool(list.map(item => () => draw(item, items.findIndex(i => i.id === item.id), items.length, signal)), CONCURRENCY);
  }
  async function remove(item: Item) {
    if (item.url) { URL.revokeObjectURL(item.url); urls.current.delete(item.url); }
    if (item.browserId) await deleteBrowserArtwork(item.browserId).catch(() => {});
    setItems(old => old.filter(i => i.id !== item.id));
  }
  async function clear() {
    for (const item of items) await remove(item);
    setName(""); setLook("");
  }
  const done = items.filter(i => i.status === "done" && i.browserId);
  function openInEditor() {
    try {
      sessionStorage.removeItem("sorastitch-pending-artwork");
      sessionStorage.setItem("sorastitch-pending-listing", JSON.stringify(done.map(i => ({ url: i.url, title: i.title, width, colors, browserId: i.browserId, mini: true }))));
      router.push("/studio");
    } catch { setError("Browser storage is unavailable. Download the PNGs and upload them in the pattern editor."); }
  }
  function sendToBundles() {
    try {
      sessionStorage.setItem(PENDING_SET_KEY, JSON.stringify({ name, designs: done.map(i => ({ browserId: i.browserId, title: i.title })) }));
      router.push("/bundles");
    } catch { setError("Browser storage is unavailable. Download the PNGs and upload them on the Bundles page."); }
  }
  async function downloadAll() {
    const folder = safeFilename(name || "mini-bundle");
    const files = await Promise.all(done.map(async (i, n) => ({ name: `${folder}/${String(n + 1).padStart(2, "0")}-${safeFilename(i.title)}.png`, data: new Uint8Array(await (await fetch(i.url!)).arrayBuffer()) })));
    downloadBlob(zipFiles(files), `${folder}-designs.zip`);
  }

  const pending = items.filter(i => i.status === "idle" || i.status === "error");
  const styleLabel = custom?.label ?? DESIGN_DIRECTIONS.find(d => d.id === style)?.label ?? "Style";
  return (
    <div className="flex min-h-full flex-col">
      <ToolLayout columns="page">
        <div data-head className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 [&_h1]:text-lg [&_h1]:font-semibold [&_h1]:tracking-tight">
          <div><h1>Matching sets</h1><p className="mt-2 max-w-[60ch] text-muted-foreground">Start with a theme. Create a collection that belongs together.</p></div>
          <span className="flex items-center gap-2 text-sm font-medium whitespace-nowrap text-muted-foreground">{items.length ? `${done.length}/${items.length} drawn` : ""}</span>
        </div>
        <ToolSidebar aria-label="Bundle design settings">
          <ToolPanel title="Your collection">
            
            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Season or occasion
              <Select value={theme} disabled={working} onChange={e => setTheme(e.target.value)}>
                {Object.entries(SEASONS).map(([group, options]) => <optgroup key={group} label={group}>{options.map(o => <option key={`${group}-${o}`} value={o}>{o}</option>)}</optgroup>)}
              </Select>
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal"><span className="flex items-baseline gap-1.5">Bundle idea<span className="pl-1 font-normal text-muted-foreground text-sm font-normal text-muted-foreground">optional</span></span>
              <Textarea rows={3} maxLength={600} disabled={working} placeholder="e.g. cute Halloween cats in costumes, spooky woodland animals, witchy kitchen" value={idea} onChange={e => setIdea(e.target.value)} />
            </label>

            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Number of designs
              <Select value={count} disabled={working} onChange={e => setCount(Number(e.target.value))}>
                {Array.from({ length: MAX_SET - MIN_SET + 1 }, (_, i) => i + MIN_SET).map(n => <option key={n} value={n}>{n} designs</option>)}
              </Select>
            </label>
          </ToolPanel>
          <ToolPanel title="Plan">
            <Button disabled={!restored || working} onClick={() => void plan()}>{planning ? <LoaderCircle className="animate-spin" /> : <Wand2 />}{planning ? "Planning…" : items.length ? "Plan a new set" : `Plan ${count} matching designs`}</Button>
            <p className="text-sm font-normal text-muted-foreground">{theme} · {styleLabel} · {width} stitches · {colors} colours</p>
          </ToolPanel>
          <Disclosure variant="frame" summary="Style & pattern settings"><div className="flex flex-col gap-4 pt-5">            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal"><span className="flex items-baseline gap-1.5">Niche<span className="pl-1 font-normal text-muted-foreground text-sm font-normal text-muted-foreground">optional</span></span>
              <Input value={niche} maxLength={100} disabled={working} placeholder="e.g. cat lovers, teachers" onChange={e => setNiche(e.target.value)} />
            </label>

            <div className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">
              <StylePicker value={[style]} disabled={working} customStyles={customStyles} onChange={next => setStyle(next.find(id => id !== style) ?? next[0] ?? style)} />
              <span className="text-sm font-normal text-muted-foreground">One style keeps the whole set matching.</span>
            </div>
            <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Detail
              <Select value={detail} disabled={working} onChange={e => setDetail(Number(e.target.value))}>
                {DETAIL_LEVELS.map((l, i) => <option key={l.label} value={i + 1} title={l.description}>{l.label}</option>)}
              </Select>
            </label>
            <div className="grid grid-cols-2 gap-2.5 grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Stitches wide
                <Select value={width} disabled={working} onChange={e => setWidth(Number(e.target.value))}>{WIDTHS.map(w => <option key={w} value={w}>{w}</option>)}</Select>
              </label>
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Colours
                <Select value={colors} disabled={working} onChange={e => setColors(Number(e.target.value))}>{COLOURS.map(c => <option key={c} value={c}>{c}</option>)}</Select>
              </label>
            </div>
          </div></Disclosure>
          <Disclosure variant="frame" summary="Image model"><div className="flex flex-col gap-4 pt-5">

            <ImageModelFields />
          </div></Disclosure>

        </ToolSidebar>
        <ToolWorkspace aria-label="Bundle designs">
          {error && <Alert variant="error" onDismiss={() => setError("")}>{error}</Alert>}
          {items.length ? (
            <>
              <div className="flex flex-col gap-3">
                <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Bundle name
                  <Input value={name} maxLength={140} disabled={working} onChange={e => setName(e.target.value)} />
                </label>
                <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Shared look <span className="text-sm font-normal text-muted-foreground">every design follows this, so the set matches</span>
                  <Textarea rows={2} maxLength={1200} disabled={working} value={look} onChange={e => setLook(e.target.value)} />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                {drawing ? <Button variant="outline" onClick={stop}><X />Stop drawing</Button> : <Button disabled={!pending.length || working} onClick={() => void create(pending)}><Sparkles />Draw {pending.length || ""} {pending.length === 1 ? "design" : "designs"}</Button>}
                <Button variant="outline" disabled={done.length < 1 || working} onClick={openInEditor} title="Opens every finished design as one listing in the pattern editor, to make the colour PDFs"><PencilRuler />Open in editor ({done.length})</Button>
                <Button variant="outline" disabled={done.length < 2 || working} onClick={sendToBundles} title="Sends the finished designs, with titles, to the Bundles page"><Package />Send to Bundles</Button>
                <Button variant="outline" disabled={!done.length} onClick={() => void downloadAll()}><Download />PNGs</Button>
                <Button variant="ghost" disabled={working || items.length >= MAX_SET} onClick={() => setItems(old => [...old, { id: newId(), title: "New design", prompt: "", status: "idle" }])}><Plus />Add design</Button>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
                {items.map((item, n) => (
                  <article key={item.id} className="flex flex-col gap-2.5 rounded-panel bg-panel p-2.5 shadow-panel [&_textarea]:min-h-0 [&_textarea]:text-sm">
                    <div className="relative aspect-square overflow-hidden rounded-control bg-muted [&_img]:size-full [&_img]:object-cover border bg-checker [&_img]:object-contain! [&_img]:p-2">
                      {item.url ? <Image src={item.url} alt={item.title} width={600} height={600} unoptimized /> : <span className="grid size-full place-items-center text-[28px] font-semibold text-muted-foreground">{n + 1}</span>}
                      {item.status === "working" || item.status === "queued" ? <div className="absolute inset-x-2 bottom-2 flex items-center gap-2 rounded-control bg-card/90 px-2.5 py-1.5 text-sm font-medium text-primary"><LoaderCircle className="animate-spin" size={18} />{item.status === "working" ? "Drawing" : "Queued"}</div> : null}
                    </div>
                    <Input value={item.title} maxLength={120} disabled={working} aria-label={`Title of design ${n + 1}`} onChange={e => patch(item.id, { title: e.target.value })} />
                    <Textarea rows={3} maxLength={800} disabled={working} aria-label={`Description of design ${n + 1}`} placeholder="What this design shows" value={item.prompt} onChange={e => patch(item.id, { prompt: e.target.value })} />
                    {item.status === "error" ? <span className="truncate text-xs text-muted-foreground text-destructive" title={item.error}>{item.error}</span> : null}
                    <div className="flex items-center gap-1.5">
                      {item.url ? <Button size="sm" variant="outline" fullWidth onClick={() => void fetch(item.url!).then(r => r.blob()).then(b => downloadBlob(b, `${safeFilename(item.title)}.png`))}><Download size={15} />PNG</Button> : null}
                      <Button size="icon-sm" variant="outline" disabled={working || item.prompt.trim().length < 10} onClick={() => void create([item])} aria-label={`Draw ${item.title} again`} title={item.url ? "Draw again" : "Draw"}>{item.url ? <RotateCcw /> : <Sparkles />}</Button>
                      <Button size="icon-sm" variant="outline" disabled={working} onClick={() => void remove(item)} aria-label={`Remove ${item.title}`} title="Remove"><Trash2 /></Button>
                    </div>
                  </article>
                ))}
              </div>
              <p className="text-sm font-normal text-muted-foreground">Next: open the set in the editor to make each design&apos;s colour PDF, then build the listing images on the Bundles page.</p>
            </>
          ) : <div className="rounded-panel border border-dashed border-input px-6 py-12 text-center text-muted-foreground [&_h3]:mb-1.5 [&_h3]:text-lg [&_h3]:font-medium [&_h3]:text-foreground [&_p]:mx-auto [&_p]:max-w-sm [&_p]:text-sm [&_svg]:mx-auto [&_svg]:mb-4 [&_svg]:text-primary"><h3>No bundle planned yet</h3><p>Choose an occasion or leave it to chance, then plan your set. Review and edit the ideas before creating artwork.</p></div>}
        </ToolWorkspace>
      </ToolLayout>
    </div>
  );
}
