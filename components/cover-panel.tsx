"use client";
import { useEffect, useState } from "react";
import { Download } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tool-layout";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Textarea } from "@/components/ui/textarea";
import { coverHeading, typedHeading } from "@/lib/bundle-pattern";
import { loadCanvasFonts } from "@/lib/canvas-fonts";
import { downloadBlob, readFile } from "@/lib/image";
import { safeFilename } from "@/lib/pattern";
import { HERO_TALL, renderTapestryHero } from "@/lib/tapestry-listing";
import type { Pattern } from "@/lib/types";

// The seller's own photo of the finished piece (e.g. an AI image): the listing's first image as a 3:4 cover with the
// shop's heading and INSTANT PDF badge, like the bundle page's cover. `text` is set once the heading is edited.
export type Cover = { img: HTMLImageElement; text?: string };
const words = (cover: Cover, pattern: Pattern) => cover.text?.trim() ? cover.text : coverHeading(0, pattern.title, [pattern]);
async function draw(cover: Cover, heading: string, shop: string, size: number) {
  await loadCanvasFonts();
  return renderTapestryHero(null, cover.img, size, false, shop, typedHeading(heading), HERO_TALL, 1, true);
}
export async function coverJpeg(cover: Cover, pattern: Pattern, shop: string) {
  const canvas = await draw(cover, words(cover, pattern), shop, 2000);
  return new Promise<Blob>((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(new Error("Could not make the cover.")), "image/jpeg", 0.92));
}

export function CoverPanel({ pattern, cover, shop, disabled, onCover, onError }: { pattern: Pattern; cover: Cover | null; shop: string; disabled: boolean; onCover: (cover: Cover | null) => void; onError: (message: string) => void }) {
  const [preview, setPreview] = useState("");
  const heading = cover ? words(cover, pattern) : "";
  useEffect(() => {
    if (!cover) return;
    let on = true;
    // Waits for a pause in typing the cover text.
    const timer = setTimeout(() => void draw(cover, heading, shop, 700).then(c => { if (on) setPreview(c.toDataURL("image/jpeg", 0.85)); }, () => { if (on) onError("The cover could not be drawn. Try another photo."); }), 250);
    return () => { on = false; clearTimeout(timer); };
    // onError is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cover, heading, shop]);
  async function pick(file: File) {
    try { const img = new Image(); img.src = await readFile(file); await img.decode(); setPreview(""); onCover({ img, text: cover?.text }); }
    catch { onError("Could not open the photo. Use a PNG, JPG, WebP or AVIF image."); }
  }
  async function download(current: Cover) {
    try { downloadBlob(await coverJpeg(current, pattern, shop), `${safeFilename(pattern.title)}-cover.jpg`); }
    catch (e) { onError(e instanceof Error ? e.message : "Could not make the cover."); }
  }
  return (
    <div className="flex flex-col gap-2">
      <span className="text-base font-medium">Hero cover · slot 1</span>
      <ImageDropzone compact id="pattern-cover" image={cover?.img.src} label="Upload your AI photo" replaceLabel="Replace photo" hint="Becomes the 3:4 cover in Download everything" disabled={disabled} onFile={f => void pick(f)} />
      {cover ? <>
        {/* eslint-disable-next-line @next/next/no-img-element -- a canvas data URL, not an optimisable asset */}
        {preview ? <img src={preview} alt="Hero cover preview (3:4)" className="w-full rounded-control border border-border" /> : <div className="aspect-[3/4] animate-pulse rounded-control bg-muted" />}
        <label className="grid gap-1 text-base">Text on cover<Textarea className="uppercase" value={cover.text ?? heading} maxLength={120} disabled={disabled} onChange={e => onCover({ ...cover, text: e.target.value })} /></label>
        <Hint>Clear the text to get the default back.</Hint>
        <Button variant="outline" fullWidth disabled={disabled} onClick={() => void download(cover)}><Download />Download cover 3:4</Button>
        <Button variant="ghost" size="sm" fullWidth disabled={disabled} onClick={() => onCover(null)}>Remove photo</Button>
      </> : null}
    </div>
  );
}
