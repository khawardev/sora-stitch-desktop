"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { ArrowDown, ArrowUp, BookOpen, ChevronLeft, ChevronRight, Download, Pencil, Shuffle, Spinner as LoaderCircle, Trash as Trash2, Upload } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Tabs } from "@/components/ui/segmented";
import { toast } from "@/components/ui/toast";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { openPdf, renderPdfPage } from "@/lib/bundle";
import { downloadBlob, downloadFolder, loadImage, readFile } from "@/lib/image";
import { bookTitle, coverSize, insideMargin, PAPERS, printedPages, spineHasText, TRIMS, type BookInfo, type Paper, type Trim } from "@/lib/kdp";
import { transaction } from "@/lib/kdp-project";
import { createMonoCoverPdf, createMonoInteriorPdf, monoPageCount, type MonoPuzzle } from "@/lib/kdp-mono";
import { GRID_SIZES, imageToMono, MONO_DEFAULTS, monoPreview, monoStats, type MonoGrid, type MonoSettings } from "@/lib/mono-mosaic";
import { COLOR_DEFAULTS, COLOR_SIZES, COLORS, colorStats, gridJpeg, imageToColor, reshape, SHAPES, shapeFor, type ColorGrid, type ColorSettings, type Shape } from "@/lib/color-mosaic";
import { colorBookChecks, colorPageCount, colourInk, createColorCoverPdf, createColorInteriorPdf, printCost, type ColorPuzzle } from "@/lib/kdp-color";
import { COVER_CELLS, colorCoverJpeg, colorSpineJpeg, colorTitleJpeg, COVER_DESIGNS, PROPS, type CoverDesign, type Props } from "@/lib/color-cover";
import { loadCoverFonts } from "@/lib/book-cover";
import { ColorCellEditor } from "@/components/color-cell-editor";
import { safeFilename } from "@/lib/pattern";

// Monochrome mosaic book: pictures → number grids drawn with six pen marks → KDP paperback interior and cover PDFs.
// Colour mystery book (kind "color"): the same flow with a 24-colour code on black pages. Each kind saves its own book.
type Kind = "mono" | "color";
type Item = { id: string; src: string; title: string; grid?: MonoGrid | ColorGrid; edited?: ColorGrid; shape?: Shape; slot: number };
// edited: hand-painted cells, used instead of converting. shape: this picture's own cell shape, instead of the book's.
// slot: its turn in the mixed shapes, so adding or moving pictures never changes the shape of the others.
type Saved = { format: "sorastitch-mono"; version: 1; kind?: Kind; color?: ColorSettings; design?: CoverDesign; coverId?: string; backIds?: string[]; look?: number; bonusLink?: string; info: BookInfo; settings: MonoSettings; reviewLink: string; items: Omit<Item, "grid">[] };
// Trims wide enough for a 44-square grid with numbers at KDP's 7 pt minimum.
const BIG_TRIMS: Trim[] = ["8.5x11", "8.25x11", "8.27x11.69", "8x10"];
const BW: Paper[] = ["bw-white", "bw-cream"], INKS: Paper[] = ["standard-color", "premium-color", ...BW];
const designOf = (v: unknown): CoverDesign => typeof v === "string" && Object.hasOwn(COVER_DESIGNS, v) ? v as CoverDesign : "bright";
// A colour book still on the first default title moves to the final title and cover.
const COLOR_TITLE = "101 Color by Number | Mysteries";
const latest = (v: Saved): Saved => v.kind === "color" && v.info.title.trim() === "Hidden Picture | Color by Number" ? { ...v, design: "bright", info: { ...v.info, title: COLOR_TITLE } } : v;
// Books saved with the withdrawn conversions (looks 2 and 3) go back to the default grid size and colour settings once.
const settled = (v: Saved): Saved => v.kind === "color" && v.look && v.look < 4 ? { ...v, color: { ...COLOR_DEFAULTS, ...v.color, size: COLOR_DEFAULTS.size, contrast: COLOR_DEFAULTS.contrast, saturation: COLOR_DEFAULTS.saturation } } : v;
// Books still on the old default boost (it turned peach skin yellow) move to the artwork's own colours once; chosen values stay.
const restored = (saved: Saved): Saved => { const v = settled(saved); return v.kind === "color" && (v.look ?? 0) < 6 && v.color?.contrast === 1.15 && v.color.saturation === 1.2 ? { ...v, color: { ...v.color, contrast: COLOR_DEFAULTS.contrast, saturation: COLOR_DEFAULTS.saturation } } : v; };
const PROMPT = "Grayscale illustration of {subject}, one subject centred and filling the frame, plain pure white background, strong light and shadow, large simple shapes, smooth tones, no text, no thin outlines, portrait 3:4";
// Books saved before pictures had a slot: their place in the list, which is what gave them their shape.
const slotted = (items: Item[]): Item[] => items.map((i, k) => ({ ...i, shape: SHAPES.find(s => s === i.shape), slot: Number.isInteger(i.slot) ? i.slot : k }));
const plural = (s: Shape) => `${s[0].toUpperCase()}${s.slice(1)}s`;
const message = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";
const nameOf = (file: string) => file.replace(/\.[^.]+$/, "").replace(/^\d+[\s._-]*/, "").replace(/[-_]+/g, " ").trim().replace(/\b\w/g, c => c.toUpperCase()).slice(0, 40) || "Mystery picture";
// One message at a time: the next action replaces the last one instead of piling up.
const say = (message: string, state: "success" | "error" = "success") => { toast({ id: "book", message, state }); };
const KEYS: Record<Kind, string> = { mono: "mono", color: "color-mystery" };
// Pasted once into an image chat (ChatGPT, Gemini): the reader of it types a theme and it picks subjects, backgrounds and colours itself.
const COLOR_PROMPT = `THEME: [type your theme here, e.g. Christmas, Halloween, USA landscapes, flowers, random]

You are the art director of a color-by-number mystery book printed on black pages. I only give you a theme. You decide everything else.

HOW WE WORK
1. First list 10 different subjects for my theme, one short line each. Stay on the theme. Where it allows, mix the types: animals, people's faces, buildings, plants, objects, food, vehicles, scenes, fantasy. Every subject must be recognizable at once from its shape and colors. If the theme is "random", take each subject from a different world.
2. Then make picture 1 as one separate image. When I say "next", make the next one. After 10, list 10 new subjects. Never repeat a subject, pose or layout.
3. If I send only a new theme, start again with it.

BACKGROUND: choose what suits the subject, and change it from picture to picture
- pure black with a few big bright dots, stars or snowflakes
- pure black above, chunky colorful plants, snow or ground below
- pure black with short thick diagonal streaks of color
- close-up cropped by the edges, black only in the shadows
- full scene with sky and ground, black shadows between the shapes

BLACK: pure #000000, about 25 to 45% of the picture. Spread it through the picture and inside the subject as deep shadows, not only around it. No grey haze, no glow fading into black.

COLOR: use 8 to 12 colors per picture, only from this list, plus white for small highlights:
${COLORS.map(c => `${c.name} #${c.rgb.map(v => v.toString(16).padStart(2, "0")).join("")}`).join(", ")}.
Flat, clean, saturated colors with crisp edges between them. Each part of the subject has a light, a middle and a dark color. Put contrasting colors side by side. No single color except black covers more than 20%. Natural colors for things people know (a red cardinal, a green tree), bold ones for the rest.

SHAPE: one large subject filling most of the frame, or one clear landmark in a scene. Big chunky shapes, large clear eyes on faces and animals. The picture will be reduced to only 30 x 40 cells, so every important detail must be at least 1/15 of the picture's width. No thin lines, tiny details, texture, noise or blur.

NEVER: text, letters, numbers, logos, watermarks, frames, borders, a pixel grid or mosaic effect, brand or movie characters, real people.

FORMAT: portrait 3:4, one picture per image, high resolution.`;
const load = (kind: Kind) => transaction<unknown>("readonly", s => s.get(KEYS[kind])).then(v => v as Saved | undefined);
const save = (v: Saved) => transaction("readwrite", s => s.put(v, KEYS[v.kind ?? "mono"]));
// A 100-picture book must stay light to save and convert; 57 rows never need more than 600 px.
async function shrink(src: string) {
  const img = new Image(); img.src = src; await img.decode();
  const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const ctx = c.getContext("2d")!; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, c.width, c.height); ctx.imageSmoothingQuality = "high"; ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", .9);
}

function previewUrl(g: MonoGrid) {
  const img = monoPreview(g, 6), c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  c.getContext("2d")!.putImageData(new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, img.width, img.height), 0, 0);
  return c.toDataURL("image/png");
}

const validGrid = (g?: ColorGrid) => !!g && SHAPES.includes(g.shape) && g.cols > 0 && g.rows > 0 && Array.isArray(g.cells) && g.cells.length === g.cols * g.rows && g.cells.every(v => Number.isInteger(v) && v >= -1 && v < COLORS.length);
// Finished picture and stats, once per converted grid.
const seen = new WeakMap<object, { url: string; stats: { blank: number; warnings: string[] } }>();
function previewOf(g: MonoGrid | ColorGrid) {
  let v = seen.get(g);
  if (!v) seen.set(g, v = "shape" in g ? { url: gridJpeg(g, 600), stats: colorStats(g) } : { url: previewUrl(g), stats: monoStats(g) });
  return v;
}

export function MonoStudio() {
  const [kind, setKind] = useState<Kind>("color");
  return <Studio key={kind} kind={kind} setKind={setKind} />;
}

function Studio({ kind, setKind }: { kind: Kind; setKind: (k: Kind) => void }) {
  const color = kind === "color";
  const [info, setInfo] = useState<BookInfo>({ title: color ? COLOR_TITLE : "Monochrome | Mystery Mosaics", subtitle: color ? "Reveal a mystery on every black page" : "Color by number with one black pen", author: "", trim: "8.5x11", paper: color ? "standard-color" : "bw-white" });
  const [settings, setSettings] = useState<MonoSettings>(MONO_DEFAULTS);
  const [colorSettings, setColorSettings] = useState<ColorSettings>(COLOR_DEFAULTS);
  const [design, setDesign] = useState<CoverDesign>("bright"), [coverId, setCoverId] = useState(""), [backIds, setBackIds] = useState<string[]>([]), [designs, setDesigns] = useState<{ id: CoverDesign | "back"; url: string }[]>([]);
  const [reviewLink, setReviewLink] = useState(""), [bonusLink, setBonusLink] = useState("");
  const [items, setItems] = useState<Item[]>([]), [openId, setOpenId] = useState("");
  const [guides, setGuides] = useState(false), [aplus, setAplus] = useState<{ name: string; alt: string; url: string }[]>([]);
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [loaded, setLoaded] = useState(false);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null), [shown, setShown] = useState<"interior" | "cover">("interior"), [at, setAt] = useState(0);
  const pixels = useRef(new Map<string, Awaited<ReturnType<typeof loadImage>>>());
  const fileInput = useRef<HTMLInputElement>(null), picturesPanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    load(kind).then(saved => {
      const v = saved && restored(latest(saved));
      if (v?.format === "sorastitch-mono") { setInfo(v.info); setSettings(v.settings); setColorSettings({ ...COLOR_DEFAULTS, ...v.color }); setDesign(designOf(v.design)); setCoverId(v.coverId ?? ""); setBackIds(v.backIds ?? []); setReviewLink(v.reviewLink); setBonusLink(v.bonusLink ?? ""); setItems(slotted(v.items)); }
    }).catch(e => setError(message(e))).finally(() => setLoaded(true));
  }, [kind]);
  const book = (): Saved => ({ format: "sorastitch-mono", version: 1, look: 6, kind, color: colorSettings, design, coverId, backIds, bonusLink, info, settings, reviewLink, items: items.map(({ id, src, title, edited, shape, slot }) => ({ id, src, title, edited, shape, slot })) });
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => void save(book()).catch(e => setError(message(e))), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, info, settings, colorSettings, design, coverId, backIds, reviewLink, bonusLink, items]);
  const switchKind = (k: Kind) => run("switch", async () => { await save(book()); setKind(k); });

  const bookShape = (it: Item) => shapeFor(colorSettings, (it.slot % SHAPES.length + SHAPES.length) % SHAPES.length), shapeOf = (it: Item) => it.shape ?? bookShape(it);
  // Every picture is converted again when the grid settings change: once a slider rests, one picture at a time, so the page never freezes.
  useEffect(() => {
    let live = true;
    const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
    (async () => {
      await pause(200);
      for (const it of items) {
        await pause(0);
        if (!live) return;
        let px = pixels.current.get(it.src);
        if (!px) pixels.current.set(it.src, px = await loadImage(it.src));
        const grid = color ? imageToColor(px, shapeOf(it), colorSettings) : imageToMono(px, settings);
        if (!live) return;
        setItems(list => list.map(x => x.id === it.id && x.shape === it.shape ? { ...x, grid: x.edited ?? grid } : x));
      }
    })().catch(e => setError(message(e)));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, colorSettings, items.map(i => i.id).join()]);

  const ready = items.filter(i => i.grid).map(i => ({ title: i.title, grid: i.grid!, src: i.src })), mono = ready as MonoPuzzle[], colour = ready as (ColorPuzzle & { src: string })[];
  const previews = useMemo(() => new Map(items.filter(i => i.grid).map(i => [i.id, previewOf(i.grid!)])), [items]);
  const pages = (color ? colorPageCount : monoPageCount)(ready.length), printed = printedPages(pages), size = coverSize(info.trim, printed, info.paper);
  let need = 1; while (printedPages((color ? colorPageCount : monoPageCount)(need)) < PAPERS[info.paper].min) need++;
  let spineNeed = ready.length; while (spineNeed < 1000 && !spineHasText(printedPages((color ? colorPageCount : monoPageCount)(spineNeed)), info.paper)) spineNeed++;
  // Until the spine is thick enough for text, the cover preview shows the finished book: the number of pictures in the title, or the fewest that give a spine.
  const planned = spineNeed > ready.length ? Math.max(spineNeed, Number(/^\d{2,3}(?=\s)/.exec(info.title.trim())?.[0] ?? 0)) : ready.length;
  const checks = color ? colorBookChecks(colour, info, { reviewLink, bonusLink }) : [], unmet = checks.filter(c => c.level === "error").length;

  const fail = (e: unknown) => { setError(message(e)); say(message(e), "error"); };
  async function add(files: File[]) {
    try {
      const added = await Promise.all(files.map(async f => ({ id: crypto.randomUUID(), src: color ? await shrink(await readFile(f)) : await readFile(f), title: nameOf(f.name) })));
      // New pictures go on top; the first picture was the cover unless one was chosen, so it stays the cover.
      if (items.length && !items.some(i => i.id === coverId)) setCoverId(items[0].id);
      setItems(list => { const first = Math.min(added.length, ...list.map(i => i.slot)) - added.length; return [...added.map((a, k) => ({ ...a, slot: first + k })), ...list]; });
      picturesPanel.current?.scrollIntoView({ behavior: "smooth", block: "start" }); say(added.length === 1 ? "Picture added" : `${added.length} pictures added`);
    } catch (e) { fail(e); }
  }
  const move = (i: number, d: number) => { say(`Moved to place ${i + d + 1}`); setItems(list => { const next = [...list], j = i + d; if (j < 0 || j >= next.length) return list; [next[i], next[j]] = [next[j], next[i]]; return next; }); };
  function shuffle() {
    const before = items.map(i => i.id), order = [...before];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const sortBy = (ids: string[]) => setItems(list => [...list].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)));
    // The first picture was the cover unless one was chosen, so it stays the cover.
    if (!before.includes(coverId)) setCoverId(before[0]);
    sortBy(order);
    toast({ id: "book", message: "Pictures shuffled", action: { label: "Undo", run: () => { sortBy(before); say("Order restored"); } } });
  }
  const patch = (id: string, change: Partial<Item>) => setItems(list => list.map(x => x.id === id ? { ...x, ...change } : x));
  function resetEdits(it: Item) {
    const px = pixels.current.get(it.src);
    if (px) { patch(it.id, { edited: undefined, grid: imageToColor(px, shapeOf(it), colorSettings) }); say("Picture reset"); }
  }
  // One picture's own cell shape (none = the book's). Hand-painted cells are carried over; others are converted again.
  function changeShape(it: Item, own?: Shape) {
    const shape = own ?? bookShape(it), px = pixels.current.get(it.src), old = it.grid as ColorGrid;
    if (!px) return;
    const grid = old.shape === shape ? old : it.edited ? reshape(it.edited, shape, COLOR_SIZES[colorSettings.size][shape]) : imageToColor(px, shape, colorSettings);
    patch(it.id, { shape: own, grid, edited: it.edited && grid }); setDesigns([]); setAplus([]); say(`Cells: ${plural(shape)}`);
  }
  const shapeOptions = (it: Item) => <><option value="">Book setting ({plural(bookShape(it))})</option>{SHAPES.map(s => <option key={s} value={s}>{plural(s)}</option>)}</>;
  const opened = color ? items.find(i => i.id === openId && i.grid) : undefined;
  const base = safeFilename(bookTitle(info.title));

  async function run(label: string, work: () => Promise<void>, done = "") {
    setBusy(label); setError("");
    try { await work(); if (done) say(done); } catch (e) { fail(e); } finally { setBusy(""); }
  }
  // The covers, from the chosen picture (or the first) and the ones after it. The back takes its own three, topped up when some were removed.
  async function coverInput(back = backIds) {
    await loadCoverFonts();
    const list = items.filter(i => i.grid).sort((a, b) => +(b.id === coverId) - +(a.id === coverId)), first = list[0], rest = list.length > 1 ? list.slice(1) : list;
    const chosen = back.flatMap(id => rest.find(i => i.id === id) ?? []), backs = [...chosen, ...rest.filter(i => !chosen.includes(i))].slice(0, 3);
    const px = pixels.current.get(first.src) ?? await loadImage(first.src), four = SHAPES.map(s => first.edited ? reshape(first.edited, s, COVER_CELLS[s]) : imageToColor(px, s, colorSettings, COVER_CELLS[s])), gridsOf = (l: Item[]) => l.map(i => i.grid as ColorGrid);
    const props: Props = Object.fromEntries(await Promise.all(PROPS.map(async k => { const img = new Image(); img.src = `/cover-props/${k}.png`; await img.decode(); return [k, img]; })));
    return { blackDone: colorSettings.blackDone, props, title: info.title, author: info.author, count: colour.length, grids: gridsOf(list.slice(0, 6)), four, backs: gridsOf(backs), shapes: SHAPES.filter(s => colour.some(p => p.grid.shape === s)) };
  }
  const front = async (d: CoverDesign, opts: Parameters<typeof colorCoverJpeg>[3] = {}) => colorCoverJpeg(d, await coverInput(), TRIMS[info.trim], opts);
  const showDesigns = () => run("designs", async () => { const made: typeof designs = []; for (const id of Object.keys(COVER_DESIGNS) as CoverDesign[]) made.push({ id, url: await front(id, { dpi: 60 }) }); made.splice(1, 0, { id: "back", url: await front("bright", { dpi: 60, back: true }) }); setDesigns(made); }, "Covers ready");
  const shuffleBack = () => run("back", async () => {
    const rest = items.filter(i => i.grid && i.id !== (items.some(x => x.id === coverId) ? coverId : items[0].id)).map(i => i.id), ids: string[] = [];
    while (ids.length < 3 && rest.length) ids.push(...rest.splice(Math.floor(Math.random() * rest.length), 1));
    const url = colorCoverJpeg("bright", await coverInput(ids), TRIMS[info.trim], { dpi: 60, back: true });
    setBackIds(ids); setDesigns(list => list.map(d => d.id === "back" ? { ...d, url } : d));
  }, "Back cover pictures changed");
  const interior = async () => color ? createColorInteriorPdf(colour, info, (await loadCoverFonts(), colorTitleJpeg(info, TRIMS[info.trim], insideMargin(printed), colourInk(info.paper))), { reviewLink, bonusLink, blackDone: colorSettings.blackDone }) : createMonoInteriorPdf(mono, info, { reviewLink });
  const preview = () => run("preview", async () => { setPdf(await openPdf((await interior()).doc.output("arraybuffer"), 500 * 1024 * 1024)); setShown("interior"); setAt(0); }, "Interior preview ready");
  const cover = async (n = ready.length) => { const pages = (color ? colorPageCount : monoPageCount)(n), size = coverSize(info.trim, printedPages(pages), info.paper); return color ? createColorCoverPdf(info, pages, { front: await front(design), back: await front(design, { back: true }), spine: colorSpineJpeg(info.title, info.author, [size.spine, size.height]) }, guides) : createMonoCoverPdf(mono, info, pages, guides); };
  const previewCover = () => run("preview-cover", async () => { setPdf(await openPdf((await cover(planned)).doc.output("arraybuffer"), 500 * 1024 * 1024)); setShown("cover"); }, "Cover preview ready");
  const downloadInterior = () => run("interior", async () => downloadBlob((await interior()).doc.output("blob"), `${base}-interior.pdf`));
  const downloadCover = () => run("cover", async () => downloadBlob((await cover()).doc.output("blob"), `${base}-cover${guides ? "-guides" : ""}.pdf`));
  // Amazon A+ images: painted from this book's cover and pictures.
  const showAplus = () => run("aplus", async () => {
    const { colorAplus } = await import("@/lib/color-aplus"), input = await coverInput(), trim = TRIMS[info.trim], dpi = 150;
    const picture = async (url: string) => { const img = new Image(); img.src = url; await img.decode(); return img; };
    const whole = await picture(colorCoverJpeg(design, input, trim, { dpi })), cover = document.createElement("canvas"); cover.width = trim[0] * dpi; cover.height = trim[1] * dpi; cover.getContext("2d")!.drawImage(whole, 0, -.125 * dpi);
    setAplus(colorAplus({ grids: colour.map(p => p.grid), cover, props: input.props, blackDone: input.blackDone }).map(({ name, alt, canvas }) => ({ name, alt, url: canvas.toDataURL("image/jpeg", .92) })));
  }, "A+ images ready");
  const downloadAplus = () => run("aplus-zip", async () => {
    const files = await Promise.all(aplus.map(async (a, i) => ({ name: `${String(i + 1).padStart(2, "0")}-${a.name}.jpg`, data: new Uint8Array(await (await fetch(a.url)).arrayBuffer()) })));
    await downloadFolder([...files, { name: "alt-text.txt", data: new TextEncoder().encode(aplus.map((a, i) => `${files[i].name}\n${a.alt}\n`).join("\n")) }], `${base}-amazon-aplus`);
  });
  const exportBackup = () => downloadBlob(new Blob([JSON.stringify(book())], { type: "application/json" }), `${base}.mono.json`);
  async function importBackup(file: File) {
    try {
      const v = restored(JSON.parse(await file.text()) as Saved);
      if (v.format !== "sorastitch-mono" || !Array.isArray(v.items) || !v.items.every(i => typeof i.src === "string" && i.src.startsWith("data:image/"))) throw new Error("This isn't a mosaic book backup.");
      if ((v.kind ?? "mono") !== kind) throw new Error(`This backup is a ${color ? "pen-mark" : "colour mystery"} book: switch the book type first.`);
      setInfo(v.info); setSettings({ ...MONO_DEFAULTS, ...v.settings }); setColorSettings({ ...COLOR_DEFAULTS, ...v.color }); setDesign(designOf(v.design)); setCoverId(v.coverId ?? ""); setBackIds(v.backIds ?? []); setReviewLink(v.reviewLink ?? ""); setBonusLink(v.bonusLink ?? ""); setItems(slotted(v.items.map(i => ({ id: i.id || crypto.randomUUID(), src: i.src, title: String(i.title ?? ""), edited: validGrid(i.edited) ? i.edited : undefined, shape: i.shape, slot: i.slot })))); say("Backup imported");
    } catch (e) { fail(e); }
  }

  const spreadPages = pdf ? (at === 0 ? [1] : [at * 2, at * 2 + 1].filter(n => n <= pdf.numPages)) : [];
  if (!loaded) return <main className="p-8" role="status">Loading saved book…</main>;
  return <main className="mx-auto w-full max-w-[1080px] p-4 pb-10 min-[1000px]:p-8">
    <div className="mb-4"><h1 className="text-lg font-semibold tracking-tight">Color by number book</h1><p className="mt-1.5 text-muted-foreground">{color ? "Turn pictures into colour-by-number mysteries: 24 colours, black pages, a KDP paperback interior and cover." : "Turn pictures into one-colour colour-by-number puzzles: six pen marks, a KDP paperback interior and cover."}</p>
      <Tabs id="book-type" className="mt-3" panels={false} items={[{ value: "color", label: "Colour mystery" }, { value: "mono", label: "One pen" }]} value={kind} onValueChange={k => { if (!busy && k !== kind) void switchKind(k); }} /></div>
    {error && <div className="mb-5 rounded-control border border-destructive bg-muted px-4.5 py-3.5 text-sm text-destructive" role="alert">{error}</div>}
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <aside className="grid min-w-0 content-start gap-3 lg:sticky lg:top-3 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
        <div className="bg-background lg:sticky lg:top-0 lg:z-10"><Panel title="Add pictures">
          <ImageDropzone id="mono-pictures" label="Add pictures" compact replaceLabel="Add pictures" onFiles={files => void add(files)} hint="One picture per puzzle · PNG, JPG, WebP or AVIF" />
        </Panel></div>
        <Panel title="Book">
          <label className="grid gap-1 text-base">Title<Input value={info.title} maxLength={90} onChange={e => setInfo({ ...info, title: e.target.value })} /><span className="text-muted-foreground">| splits the title over two lines.</span></label>
          <label className="grid gap-1 text-base">Subtitle<Input value={info.subtitle} maxLength={120} onChange={e => setInfo({ ...info, subtitle: e.target.value })} /></label>
          <label className="grid gap-1 text-base">Author<Input value={info.author} maxLength={60} onChange={e => setInfo({ ...info, author: e.target.value })} /></label>
          <label className="grid gap-1 text-base">ISBN (optional)<Input value={info.isbn ?? ""} maxLength={20} onChange={e => setInfo({ ...info, isbn: e.target.value })} /></label>
          <label className="grid gap-1 text-base">Copyright page lines (optional)<Textarea rows={2} value={info.links ?? ""} placeholder="Website, shop, social" onChange={e => setInfo({ ...info, links: e.target.value })} /></label>
          <label className="grid gap-1 text-base">Review link (optional)<Input value={reviewLink} maxLength={200} onChange={e => setReviewLink(e.target.value)} /></label>
          {color && <label className="grid gap-1 text-base">Bonus link (optional)<Input value={bonusLink} maxLength={200} placeholder="https://" onChange={e => setBonusLink(e.target.value)} /><span className="text-muted-foreground">Printed as a QR code on the last page.</span></label>}
          <label className="grid gap-1 text-base">Trim size<Select value={info.trim} onChange={e => setInfo({ ...info, trim: e.target.value as Trim })}>{BIG_TRIMS.map(t => <option key={t} value={t}>{TRIMS[t].join("\" × ")}&quot;</option>)}</Select></label>
          <label className="grid gap-1 text-base">Paper<Select value={info.paper} onChange={e => setInfo({ ...info, paper: e.target.value as Paper })}>{(color ? INKS : BW).map(p => <option key={p} value={p}>{PAPERS[p].label}</option>)}</Select><span className="text-muted-foreground">{!color ? "White paper keeps the greys clean." : `${colourInk(info.paper) ? "Key pages and solutions print in real colour." : "Black ink: key pages can only name the colours."} About $${printCost(info.paper, Math.max(printed, PAPERS[info.paper].min)).toFixed(2)} a copy to print in the US. KDP can't change this after publishing.`}</span></label>
        </Panel>
        <Panel title="Download for KDP">
          <Button disabled={!ready.length || !!busy} onClick={() => void downloadInterior()}>{busy === "interior" ? <LoaderCircle className="animate-spin" /> : <Download />}Interior PDF</Button>
          <Button disabled={!ready.length || !!busy} onClick={() => void downloadCover()}>{busy === "cover" ? <LoaderCircle className="animate-spin" /> : <Download />}Cover PDF</Button>
          <label className="flex items-center gap-2 text-base"><Checkbox checked={guides} onCheckedChange={v => setGuides(v === true)} />Cover with spine and barcode guides (check only, don&apos;t upload)</label>
          <p className="text-base text-muted-foreground">{ready.length} puzzles · {printed} pages · spine {size.spine.toFixed(3)}&quot; · cover {size.width.toFixed(3)}&quot; × {size.height.toFixed(3)}&quot;</p>
          {spineNeed > ready.length && <p className="text-base text-muted-foreground">Spine text is off: the spine is too thin. Title and author appear on it by themselves from {spineNeed} pictures. Press Preview cover to see the finished spine.</p>}
          <p className="text-base text-muted-foreground">In KDP choose: <b>{TRIMS[info.trim].join("\" × ")}&quot;</b> · <b>{PAPERS[info.paper].label}</b> · <b>{color ? "Bleed" : "No bleed"}</b> · matte cover.{color && " Leave “low-content” unticked, and declare AI pictures if you used any."}</p>
          {unmet > 0 && ready.length > 0 && <p className="text-base">You can download now, but fix the {unmet === 1 ? "✗ point" : `${unmet} ✗ points`} below before you upload to KDP.</p>}
          {color && <ul className="grid gap-1 text-base" aria-label="Checks before upload">{checks.map(c => <li key={c.text} className={c.level === "ok" ? "text-muted-foreground" : c.level === "warn" ? "text-amber-700" : "text-destructive"}>{c.level === "ok" ? "✓" : c.level === "warn" ? "!" : "✗"} {c.text}</li>)}</ul>}
        </Panel>
        {color ? <Panel title="Grid">
          <label className="grid gap-1 text-base">Size<Select value={colorSettings.size} onChange={e => setColorSettings({ ...colorSettings, size: e.target.value as ColorSettings["size"] })}>{Object.entries(COLOR_SIZES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></label>
          <label className="grid gap-1 text-base">Cells<Select value={colorSettings.shape} onChange={e => setColorSettings({ ...colorSettings, shape: e.target.value as ColorSettings["shape"] })}><option value="mixed">Mixed (all four shapes)</option>{SHAPES.map(s => <option key={s} value={s}>{plural(s)}</option>)}</Select>{items.some(i => i.shape) && <span className="text-muted-foreground">Pictures with their own cell shape keep it.</span>}</label>
          <label className="grid gap-1 text-base">Colours per picture: up to {colorSettings.maxColors}<input type="range" min={4} max={24} value={colorSettings.maxColors} onChange={e => setColorSettings({ ...colorSettings, maxColors: +e.target.value })} /></label>
          <label className="grid gap-1 text-base">Contrast {colorSettings.contrast.toFixed(2)}<input type="range" min={.6} max={1.8} step={.05} value={colorSettings.contrast} onChange={e => setColorSettings({ ...colorSettings, contrast: +e.target.value })} /></label>
          <label className="grid gap-1 text-base">Saturation {colorSettings.saturation.toFixed(2)}<input type="range" min={.6} max={2} step={.05} value={colorSettings.saturation} onChange={e => setColorSettings({ ...colorSettings, saturation: +e.target.value })} /></label>
          <label className="flex items-center gap-2 text-base"><Checkbox checked={colorSettings.crop} onCheckedChange={v => setColorSettings({ ...colorSettings, crop: v === true })} />Crop pictures to fill the page</label>
          <label className="flex items-center gap-2 text-base"><Checkbox checked={!!colorSettings.blackDone} onCheckedChange={v => { setColorSettings({ ...colorSettings, blackDone: v === true }); setDesigns([]); setAplus([]); say(v === true ? "Black cells print black" : "Readers colour the black cells"); }} />Print black cells already black</label>
          <p className="text-base text-muted-foreground">On: black areas are printed for the reader, with no code 0 to colour. Off: readers colour the black themselves. Press Preview interior to see it.</p>
          {items.some(i => i.edited) && <p className="text-base text-muted-foreground">Hand-edited pictures keep their cells: these settings don&apos;t change them until you reset them in View &amp; edit.</p>}
          <Button variant="outline" size="sm" onClick={() => { setColorSettings(COLOR_DEFAULTS); say("Grid reset to defaults"); }}>Reset to defaults</Button>
        </Panel> : <Panel title="Grid">
          <label className="grid gap-1 text-base">Size<Select value={GRID_SIZES.findIndex(g => g.cols === settings.cols && g.rows === settings.rows)} onChange={e => { const g = GRID_SIZES[+e.target.value]; setSettings({ ...settings, cols: g.cols, rows: g.rows }); }}>{GRID_SIZES.map((g, k) => <option key={k} value={k}>{g.label}</option>)}</Select></label>
          <label className="grid gap-1 text-base">Contrast {settings.contrast.toFixed(2)}<input type="range" min={.6} max={1.8} step={.05} value={settings.contrast} onChange={e => setSettings({ ...settings, contrast: +e.target.value })} /></label>
          <label className="grid gap-1 text-base">Lighter ↔ darker {settings.darken > 0 ? "+" : ""}{settings.darken.toFixed(2)}<input type="range" min={-.3} max={.3} step={.02} value={settings.darken} onChange={e => setSettings({ ...settings, darken: +e.target.value })} /></label>
          <label className="flex items-center gap-2 text-base"><Checkbox checked={settings.removeBackground} onCheckedChange={v => setSettings({ ...settings, removeBackground: v === true })} />Plain background → blank squares</label>
        </Panel>}
        <Panel title="Backup" closed>
          <Button variant="outline" size="sm" disabled={!items.length} onClick={exportBackup}><Download />Export backup</Button>
          <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}><Upload />Import backup</Button>
          <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" aria-label="Import backup" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importBackup(f); }} />
          <p className="text-base text-muted-foreground">The book saves in this browser as you work. Import replaces it.</p>
        </Panel>
        <Panel title="AI picture prompt" closed>
          <p className="text-base text-muted-foreground">{color ? "Pictures with one big subject and strong colours read best." : "Pictures with big shapes and strong shading on white read best."} {color ? "Paste this into ChatGPT or Gemini and type your theme on the first line:" : "Use this in Ideas & artwork or any image model, replacing {subject}:"}</p>
          <Textarea readOnly aria-label="AI picture prompt" className="h-56 resize-none overflow-y-auto" value={color ? COLOR_PROMPT : PROMPT} />
          <Button variant="outline" size="sm" onClick={() => void navigator.clipboard.writeText(color ? COLOR_PROMPT : PROMPT).then(() => say("Prompt copied"), fail)}>Copy prompt</Button>
        </Panel>
      </aside>

      <div className="grid min-w-0 content-start gap-3">
        {color && <Panel title="Cover design" meta={COVER_DESIGNS[design]}>
          <div className="flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" disabled={!ready.length || !!busy} onClick={() => void showDesigns()}>{busy === "designs" ? <LoaderCircle className="animate-spin" /> : <BookOpen />}{designs.length ? "Redraw covers" : "Show all covers"}</Button><span className="text-base text-muted-foreground">Pick a picture, then a design.</span></div>
          {items.length > 0 && <div className="grid gap-1 text-base">Cover picture<div className="grid max-h-64 grid-cols-6 gap-2 overflow-y-auto p-0.5" role="radiogroup" aria-label="Cover picture">{items.map((i, k) => { const on = i.id === (items.some(x => x.id === coverId) ? coverId : items[0].id); return <button key={i.id} type="button" role="radio" aria-checked={on} aria-label={i.title} title={`${k + 1}. ${i.title}`} onClick={() => { setCoverId(i.id); setDesigns([]); say("Cover picture changed"); }} className={`rounded-control border p-1 ${on ? "border-foreground bg-muted ring-1 ring-foreground" : "hover:bg-muted"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={i.src} alt="" loading="lazy" className="aspect-[3/4] w-full rounded object-cover" />
          </button>; })}</div></div>}
          {designs.length > 0 && <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Cover design">{designs.map(d => d.id === "back" ? <div key="back" className="grid gap-1 rounded-control border border-transparent p-1.5 text-center text-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={d.url} alt="" className="w-full rounded" />Back cover (all designs)
            <Button size="sm" variant="outline" className="justify-self-center" disabled={items.length < 5 || !!busy} onClick={() => void shuffleBack()}><Shuffle />Shuffle pictures</Button>
          </div> : <button key={d.id} type="button" role="radio" aria-checked={design === d.id} onClick={() => { setDesign(d.id as CoverDesign); say(`Cover: ${COVER_DESIGNS[d.id as CoverDesign]}`); }} className={`grid gap-1 rounded-control border p-1.5 text-sm ${design === d.id ? "border-foreground bg-muted" : "hover:bg-muted"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={d.url} alt="" className="w-full rounded" />{COVER_DESIGNS[d.id]}
          </button>)}</div>}
        </Panel>}
        <Panel title="Book preview">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={!ready.length || !!busy} onClick={() => void preview()}>{busy === "preview" ? <LoaderCircle className="animate-spin" /> : <BookOpen />}Preview interior</Button>
            <Button size="sm" variant="outline" disabled={!ready.length || !!busy} onClick={() => void previewCover()}>{busy === "preview-cover" ? <LoaderCircle className="animate-spin" /> : <BookOpen />}Preview cover</Button>
            <Button size="sm" disabled={!ready.length || !!busy} onClick={() => void downloadInterior()}>{busy === "interior" ? <LoaderCircle className="animate-spin" /> : <Download />}Interior PDF</Button>
            <Button size="sm" disabled={!ready.length || !!busy} onClick={() => void downloadCover()}>{busy === "cover" ? <LoaderCircle className="animate-spin" /> : <Download />}Cover PDF</Button>
            {pdf && shown === "cover" && <span className="text-base text-muted-foreground">Back · spine · front</span>}
            {pdf && shown === "interior" && <div className="flex items-center gap-2">
              <Button size="icon-sm" variant="ghost" aria-label="Previous pages" disabled={at === 0} onClick={() => setAt(at - 1)}><ChevronLeft /></Button>
              <span className="text-base text-muted-foreground">Pages {spreadPages.join("–")} of {pdf.numPages}</span>
              <Button size="icon-sm" variant="ghost" aria-label="Next pages" disabled={at >= Math.floor(pdf.numPages / 2)} onClick={() => setAt(at + 1)}><ChevronRight /></Button>
            </div>}
          </div>
          {pdf && shown === "cover" && planned > ready.length && <p className="text-base">Spine shown as it will be with {planned} pictures. You have {ready.length} now, so the spine is still too thin for text and the downloaded cover leaves it blank.</p>}
          {pdf && shown === "cover" && <div className="rounded-control bg-tray p-4"><PdfPage pdf={pdf} page={1} /></div>}
          {pdf && shown === "interior" && <div className="grid grid-cols-2 rounded-control bg-tray p-4">
            {at === 0 && <div />}
            {spreadPages.map(n => <PdfPage key={n} pdf={pdf} page={n} />)}
          </div>}
        </Panel>
        {color && <Panel title="Amazon A+ images" meta={aplus.length ? `${aplus.length} images` : null}>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={!ready.length || !!busy} onClick={() => void showAplus()}>{busy === "aplus" ? <LoaderCircle className="animate-spin" /> : <BookOpen />}{aplus.length ? "Redraw images" : "Make A+ images"}</Button>
            {aplus.length > 0 && <Button size="sm" disabled={!!busy} onClick={() => void downloadAplus()}>{busy === "aplus-zip" ? <LoaderCircle className="animate-spin" /> : <Download />}Download all</Button>}
            <span className="text-base text-muted-foreground">Made from your cover and pictures. Redraw after you change them.</span>
          </div>
          {aplus.length > 0 && <><p className="text-base text-muted-foreground">1940 × 1200 JPG. Amazon takes up to five per listing. The download includes the alt text Amazon asks for.</p>
            <ul className="grid grid-cols-2 gap-3">{aplus.map((a, i) => <li key={a.name} className="grid gap-1 text-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a.url} alt={a.alt} className="w-full rounded" />{i + 1}. {a.name[0].toUpperCase() + a.name.slice(1)}
            </li>)}</ul></>}
        </Panel>}
        <div ref={picturesPanel} className="scroll-mt-3"><Panel title="Pictures" meta={items.length ? `${items.length} puzzles` : null}>
          {!items.length && <p className="text-base text-muted-foreground">No pictures yet. Use Add pictures to start.</p>}
          {items.length > 0 && items.length < need && <p className="text-base text-muted-foreground">KDP needs at least {PAPERS[info.paper].min} pages on this paper: add {need - items.length} more.</p>}
          {color && items.length > 1 && <Button variant="outline" size="sm" className="self-start" onClick={shuffle}><Shuffle />Shuffle order</Button>}
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
            {items.map((it, i) => { const p = previews.get(it.id); return <li key={it.id} className="grid content-start gap-2 rounded-control border p-3">
              <div className="grid grid-cols-2 gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={it.src} alt="" className="aspect-[3/4] w-full rounded-lg bg-muted object-contain" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p ? <img src={p.url} alt={`Finished ${it.title}`} className={`aspect-[3/4] w-full rounded-lg object-contain ${color ? "bg-black" : "bg-white [image-rendering:pixelated]"}`} /> : <div className="aspect-[3/4] animate-pulse rounded-lg bg-muted" />}
              </div>
              <Input aria-label="Picture name (shown with the solution)" value={it.title} maxLength={40} onChange={e => setItems(list => list.map(x => x.id === it.id ? { ...x, title: e.target.value } : x))} />
              {p && <p className="text-base text-muted-foreground">Mystery #{String(i + 1).padStart(2, "0")} · {Math.round(p.stats.blank * 100)}% blank{it.edited ? " · edited" : ""}</p>}
              {p?.stats.warnings.map(w => <p key={w} className="text-base text-amber-700">{w}</p>)}
              {color && <Select size="sm" aria-label={`Cell shape of ${it.title}`} title="Cell shape" disabled={!it.grid} value={it.shape ?? ""} onChange={e => changeShape(it, (e.target.value || undefined) as Shape | undefined)}>{shapeOptions(it)}</Select>}
              <div className="flex gap-1">
                <Button size="icon-sm" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                <Button size="icon-sm" variant="ghost" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                {color && <Button size="sm" variant="outline" disabled={!it.grid} onClick={() => setOpenId(it.id)}><Pencil />View &amp; edit</Button>}
                <Button size="icon-sm" variant="destructive-ghost" className="ml-auto" aria-label="Remove" onClick={() => { setItems(list => list.filter(x => x.id !== it.id)); say("Picture removed"); }}><Trash2 /></Button>
              </div>
            </li>; })}
          </ul>
        </Panel></div>
      </div>
    </div>
    {opened && <ColorCellEditor key={opened.id} title={opened.title} src={opened.src} grid={opened.grid as ColorGrid} edited={!!opened.edited} blackDone={colorSettings.blackDone} shape={opened.shape} shapes={shapeOptions(opened)} onShape={s => changeShape(opened, s)} onChange={g => patch(opened.id, { grid: g, edited: g, ...(g.shape !== (opened.grid as ColorGrid).shape ? { shape: g.shape } : {}) })} onReset={() => resetEdits(opened)} onClose={() => setOpenId("")} />}
  </main>;
}

// A card that folds away with a click on its title.
function Panel({ title, meta, closed, children }: { title: string; meta?: ReactNode; closed?: boolean; children: ReactNode }) {
  return <Disclosure open={!closed} variant="frame" summary={title} meta={meta}><div className="flex min-w-0 flex-col gap-3">{children}</div></Disclosure>;
}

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
