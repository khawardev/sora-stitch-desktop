"use client";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { Close as X, Download } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tool-layout";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Textarea } from "@/components/ui/textarea";
import { coverHeading, photoRatio, typedHeading } from "@/lib/bundle-pattern";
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
    </div>
  );
}
