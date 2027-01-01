"use client";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Close as X, Download } from "@/components/ui/icons";
import { patternId } from "@/components/kdp-studio";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tool-layout";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Textarea } from "@/components/ui/textarea";
import { coverHeading, photoRatio, typedHeading } from "@/lib/bundle-pattern";
import { renderAutoCover, renderAutoSquares } from "@/lib/auto-cover";
import { loadCanvasFonts } from "@/lib/canvas-fonts";
import { downloadBlob, downloadFolder, readFile } from "@/lib/image";
import { listingPhotoName } from "@/lib/mockup";
import { safeFilename } from "@/lib/pattern";
import { HERO_TALL, renderTapestryHero } from "@/lib/tapestry-listing";
import type { Pattern } from "@/lib/types";

// The seller's own photos of the finished piece (e.g. AI images), in listing order, like the bundle page's: the first is
// the 3:4 cover with the shop's heading, the others get the INSTANT PDF badge only and keep their shape (3:4 or 1:1).
// `text` is set once the heading is edited.
export type Cover = { photos: { id: string; img: HTMLImageElement }[]; text?: string };
const words = (cover: Cover, pattern: Pattern) => cover.text?.trim() ? cover.text : coverHeading(0, pattern.title, [pattern]);
async function draw(img: HTMLImageElement, first: boolean, heading: string, shop: string, size: number) {
  await loadCanvasFonts();
  return renderTapestryHero(null, img, size, !first, shop, typedHeading(heading), HERO_TALL, photoRatio(img.naturalWidth, img.naturalHeight), first);
}
// One photo as the finished listing JPEG; its place in the list is its Etsy slot.
async function coverJpeg(cover: Cover, i: number, pattern: Pattern, shop: string) {
  const canvas = await draw(cover.photos[i].img, i === 0, words(cover, pattern), shop, 2000);
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(new Error("Could not make the cover.")), "image/jpeg", 0.92));
  return { name: `${listingPhotoName(i + 1, i ? "photo" : "cover")}.jpg`, blob };
}
// Images drawn from the patterns themselves (lib/auto-cover.ts): the cover when there is no photo, and the 1:1 images.
const jpegFile = async (canvas: HTMLCanvasElement, name: string) => {
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(new Error("Could not make the listing images.")), "image/jpeg", 0.92));
  return { name: `${name}.jpg`, data: new Uint8Array(await blob.arrayBuffer()) };
};
export async function autoCoverFile(designs: Pattern[], title: string, shop: string) {
  await loadCanvasFonts();
  return jpegFile(renderAutoCover(designs, { title, shop }), listingPhotoName(1, "cover"));
}
// Numbered from `slot`, their place in the listing.
export async function autoSquareFiles(designs: Pattern[], title: string, shop: string, slot: number) {
  await loadCanvasFonts();
  return Promise.all(renderAutoSquares(designs, { title, shop }).map((s, i) => jpegFile(s.canvas, listingPhotoName(slot + i, s.name))));
}
// `photos`: how many photos were uploaded; the first of them is the cover.
export function AutoImages({ designs, title, shop, photos, disabled, onError }: { designs: Pattern[]; title: string; shop: string; photos: number; disabled: boolean; onError: (message: string) => void }) {
  const [previews, setPreviews] = useState<string[]>([]), [saving, setSaving] = useState(false), latest = useRef(designs), withCover = !photos;
  // `designs` is a new list on every render; the patterns in it only change when they are edited.
  const key = designs.map(patternId).join();
  useEffect(() => { latest.current = designs; });
  useEffect(() => {
    let on = true;
    // Waits for a pause in editing or typing the name.
    const timer = setTimeout(() => void loadCanvasFonts().then(() => {
      if (on) setPreviews([...(withCover ? [renderAutoCover(latest.current, { title, shop }, 500)] : []), ...renderAutoSquares(latest.current, { title, shop }, 500).map(s => s.canvas)].map(c => c.toDataURL("image/jpeg", 0.85)));
    }).catch(() => { if (on) onError("The automatic images could not be drawn."); }), 400);
    return () => { on = false; clearTimeout(timer); };
    // onError is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, title, shop, withCover]);
  async function save() {
    setSaving(true);
    try { await downloadFolder([...(withCover ? [await autoCoverFile(designs, title, shop)] : []), ...await autoSquareFiles(designs, title, shop, Math.max(1, photos) + 1)], `${safeFilename(title || "cross stitch bundle")}-automatic-images`); }
    catch (e) { onError(e instanceof Error ? e.message : "Could not make the listing images."); } finally { setSaving(false); }
  }
  return <div className="grid gap-2">
    <span className="text-base font-medium">Automatic images</span>
    {previews.length ? <div className="grid grid-cols-2 items-start gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- canvas data URLs, not optimisable assets */}
      {previews.map((src, i) => <img key={i} src={src} alt={withCover && !i ? "Automatic cover preview" : "Automatic 1:1 image preview"} className={`w-full rounded-control border border-border ${withCover && !i ? "col-span-2" : ""}`} />)}
    </div> : <div className="aspect-[3/4] animate-pulse rounded-control bg-muted" />}
    <Button variant="outline" fullWidth disabled={disabled || saving} onClick={() => void save()}><Download />{saving ? "Preparing…" : "Download automatic images"}</Button>
    <Hint>{withCover ? "The cover is image 01; upload a photo to use that instead. The 1:1 images come next, before the infographics." : "These follow your photos, before the infographics."}</Hint>
  </div>;
}
export async function coverFiles(cover: Cover, pattern: Pattern, shop: string) {
  const files: { name: string; data: Uint8Array }[] = [];
  for (const i of cover.photos.keys()) { const { name, blob } = await coverJpeg(cover, i, pattern, shop); files.push({ name, data: new Uint8Array(await blob.arrayBuffer()) }); }
  return files;
}

export function CoverPanel({ pattern, cover, shop, disabled, onCover, onError }: { pattern: Pattern; cover: Cover | null; shop: string; disabled: boolean; onCover: Dispatch<SetStateAction<Cover | null>>; onError: (message: string) => void }) {
  const [previews, setPreviews] = useState<Record<string, string>>({}), [saving, setSaving] = useState(false);
  // Places in the photo order (0 = cover) while one is dragged.
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const heading = cover ? words(cover, pattern) : "", photos = cover?.photos, off = disabled || saving;
  useEffect(() => {
    if (!photos) return;
    let on = true;
    // Waits for a pause in typing the cover text.
    const timer = setTimeout(() => void (async () => {
      const next: Record<string, string> = {};
      for (const [i, p] of photos.entries()) { if (!on) return; next[p.id] = (await draw(p.img, i === 0, heading, shop, 500)).toDataURL("image/jpeg", 0.85); }
      if (on) setPreviews(next);
    })().catch(() => { if (on) onError("The covers could not be drawn. Try other photos."); }), 250);
    return () => { on = false; clearTimeout(timer); };
    // onError is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos, heading, shop]);
  async function add(files: File[]) {
    for (const file of files) {
      try {
        const img = new Image(); img.src = await readFile(file); await img.decode();
        onCover(c => ({ ...c, photos: [...(c?.photos ?? []), { id: crypto.randomUUID(), img }] }));
      } catch { onError(`${file.name} could not be opened. Use a PNG, JPG, WebP or AVIF image.`); }
    }
  }
  const change = (edit: (list: Cover["photos"]) => Cover["photos"]) => onCover(c => { const list = c ? edit(c.photos) : []; return c && list.length ? { ...c, photos: list } : null; });
  const move = (from: number, to: number) => change(list => { if (to < 0 || to >= list.length) return list; const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); return next; });
  async function save(work: () => Promise<unknown>) {
    setSaving(true);
    try { await work(); } catch (e) { onError(e instanceof Error ? e.message : "Could not make the cover."); } finally { setSaving(false); }
  }
  return (
    <div className="flex flex-col gap-3">
      <ImageDropzone compact id="pattern-cover" label="Upload your AI photos" replaceLabel="Upload your AI photos" hint="First becomes the 3:4 cover. Other 3:4 photos stay 3:4, the rest 1:1" disabled={off} onFiles={f => void add(f)} />
      {cover ? <>
        <label className="grid gap-1 text-base">Text on cover<Textarea className="uppercase" value={cover.text ?? heading} maxLength={120} disabled={off} onChange={e => onCover({ ...cover, text: e.target.value })} /></label>
        <Hint>Clear the text to get the default back. Drag photos to change their order. The first one is the cover.</Hint>
        <ul className="grid grid-cols-2 items-start gap-2">
          {cover.photos.map((p, i) => { const label = i ? `Photo ${i + 1}` : "Cover 3:4"; return <li key={p.id} className={`grid gap-1 rounded-control ${drag?.from === i ? "opacity-40" : drag?.over === i ? "outline-2 outline-primary" : ""}`}
            onDragOver={e => { if (!drag) return; e.preventDefault(); if (drag.over !== i) setDrag({ ...drag, over: i }); }}
            onDrop={e => { if (!drag) return; e.preventDefault(); setDrag(null); if (!off) move(drag.from, i); }}>
            <div className="relative cursor-grab rounded-control active:cursor-grabbing" draggable={!off} role="group" tabIndex={0} aria-label={`${label}. Arrow keys change its place.`}
              onDragStart={e => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", label); setDrag({ from: i, over: i }); }} onDragEnd={() => setDrag(null)}
              onKeyDown={e => { const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!step || off || e.target !== e.currentTarget) return; e.preventDefault(); move(i, i + step); }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a canvas data URL, not an optimisable asset */}
              {previews[p.id] ? <img src={previews[p.id]} alt={`${label} preview`} draggable={false} className="w-full rounded-control border border-border" /> : <div className="aspect-square animate-pulse rounded-control bg-muted" />}
              <button type="button" aria-label={`Remove ${label}`} title="Remove" disabled={off} onClick={() => change(list => list.filter(x => x.id !== p.id))}
                className="absolute right-2 bottom-2 grid size-6 cursor-pointer place-items-center rounded-full bg-foreground text-background"><X size={13} /></button>
            </div>
            <div className="flex items-center justify-between gap-1">
              {i ? <Button size="sm" variant="ghost" aria-label={`Use ${label} as cover`} disabled={off} onClick={() => move(i, 0)}>Use as cover</Button> : <span className="px-2 py-1 text-sm text-muted-foreground">Cover 3:4</span>}
              <Button size="icon-sm" variant="ghost" aria-label={`Download ${label}`} title="Download JPG" disabled={off} onClick={() => void save(async () => { const f = await coverJpeg(cover, i, pattern, shop); downloadBlob(f.blob, `${safeFilename(pattern.title)}-${f.name}`); })}><Download /></Button>
            </div>
          </li>; })}
        </ul>
        <Button variant="outline" fullWidth disabled={off} onClick={() => void save(async () => downloadFolder(await coverFiles(cover, pattern, shop), `${safeFilename(pattern.title)}-cover-images`))}><Download />{saving ? "Preparing…" : "Download cover images"}</Button>
      </> : null}
      <AutoImages designs={[pattern]} title={pattern.title} shop={shop} photos={cover?.photos.length ?? 0} disabled={disabled} onError={onError} />
    </div>
  );
}
