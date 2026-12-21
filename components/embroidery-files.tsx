"use client";
import { useState } from "react";
import Image from "next/image";
import { Shirt } from "@/components/ui/icons";
import { Download, Picture as ImageIcon, Spinner as LoaderCircle, Video } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Alert } from "@/components/ui/status-alert";
import { Hint, ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { tabPanelProps } from "@/components/ui/segmented";
import { loadCanvasFonts } from "@/lib/canvas-fonts";
import { designSize, embroideryCutout, embroideryDetails, embroideryImage, embroideryVideo, parseJef, type EmbroideryDesign } from "@/lib/embroidery-file";
import { downloadBlob } from "@/lib/image";
import { safeFilename } from "@/lib/pattern";
import { recordCanvas } from "@/lib/pattern-video";

// Embroidery files tab: upload a machine file (.jef), see it sewn, and download the listing media: a 1:1 image, a
// transparent PNG, a details image (size, stitches, threads) and stitch-out videos (the design sewing itself).
// Same renderer as MCP's create_embroidery_media. "Use in mockups" sends the transparent PNG to the Mockups tab.
const toBlob = (canvas: HTMLCanvasElement, type: string) => new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error("Could not encode the image."))), type, 0.92));

export function EmbroideryFiles({ onUseInMockups }: { onUseInMockups: (design: { title: string; image: string }) => void }) {
  const [design, setDesign] = useState<EmbroideryDesign | null>(null);
  const [title, setTitle] = useState("");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function pick(file: File) {
    setError("");
    try {
      if (!/\.jef$/i.test(file.name)) throw new Error("Upload a .jef embroidery file (Janome).");
      const d = parseJef(new Uint8Array(await file.arrayBuffer()));
      await loadCanvasFonts();
      setDesign(d); setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 120));
      setPreview(embroideryImage(d, 1200).toDataURL("image/jpeg", 0.9));
    } catch (e) { setError(`${file.name}: ${e instanceof Error ? e.message : "could not be read."}`); }
  }
  async function run(label: string, task: () => Promise<void>) {
    setBusy(label); setError("");
    try { await task(); } catch (e) { setError(e instanceof Error ? e.message : `${label} failed.`); } finally { setBusy(""); }
  }
  const base = safeFilename(title || "embroidery");
  const video = (vertical: boolean) => run(vertical ? "Recording 9:16 video" : "Recording square video", async () => {
    const v = embroideryVideo(design!, vertical);
    const { blob, extension } = await recordCanvas(v.canvas, v.durationMs, v.frame, percent => setBusy(`Recording ${vertical ? "9:16" : "square"} video… ${percent}%`));
    downloadBlob(blob, `${base}-stitch-out-${vertical ? "9x16" : "square"}.${extension}`);
  });
  const size = design ? designSize(design) : null;
  return (
    <ToolLayout columns="page" className="pt-3 min-[1000px]:pt-4" {...tabPanelProps("embroidery", "files")}>
      <ToolSidebar aria-label="Embroidery file">
        <ToolPanel title="Embroidery file">
          <ImageDropzone id="embroidery-file" image={preview || null} label="Upload a .jef file" replaceLabel="Replace file" accept=".jef" hint=".jef (Janome) machine embroidery file" disabled={Boolean(busy)} onFile={file => void pick(file)} />
        </ToolPanel>
        {design ? (
          <ToolPanel title="Download">
            <Button fullWidth disabled={Boolean(busy)} onClick={() => void run("Image", async () => downloadBlob(await toBlob(embroideryImage(design), "image/jpeg"), `${base}-embroidery-1x1.jpg`))}><ImageIcon />1:1 image (2000 px)</Button>
            <Button variant="outline" fullWidth disabled={Boolean(busy)} onClick={() => void run("Details", async () => downloadBlob(await toBlob(embroideryDetails(design, title), "image/jpeg"), `${base}-details-1x1.jpg`))}><ImageIcon />Details image (size & threads)</Button>
            <Button variant="outline" fullWidth disabled={Boolean(busy)} onClick={() => void run("PNG", async () => downloadBlob(await toBlob(embroideryCutout(design), "image/png"), `${base}-embroidery.png`))}><Download />Transparent PNG</Button>
            <Button variant="outline" fullWidth disabled={Boolean(busy)} onClick={() => void video(false)}><Video />Stitch-out video · square</Button>
            <Button variant="outline" fullWidth disabled={Boolean(busy)} onClick={() => void video(true)}><Video />Stitch-out video · 9:16</Button>
            <Hint>Videos: 1080 px, 11.5 s, recorded live (MP4 or WebM). Pauses while you are on another tab.</Hint>
            <Button variant="outline" fullWidth disabled={Boolean(busy)} onClick={() => onUseInMockups({ title, image: embroideryCutout(design, 1600).toDataURL("image/png") })}><Shirt />Use in mockups</Button>
          </ToolPanel>
        ) : null}
      </ToolSidebar>
      <ToolWorkspace aria-label="Embroidery preview">
        {error ? <Alert variant="error" onDismiss={() => setError("")}>{error}</Alert> : null}
        {busy ? <Hint role="status" className="flex items-center gap-2"><LoaderCircle size={14} />{busy}</Hint> : null}
        {design && size ? (
          <div className="flex flex-col gap-4">
            <Image src={preview} alt={`${title} embroidery`} width={1200} height={1200} unoptimized className="h-auto w-full max-w-[640px] rounded-panel border" />
            <div className="flex flex-col gap-2">
              <h2 className="text-lg font-medium">{title}</h2>
              <Hint>{size.widthMm.toFixed(0)} × {size.heightMm.toFixed(0)} mm · {size.widthIn.toFixed(2)} × {size.heightIn.toFixed(2)} in · {design.stitchCount.toLocaleString("en-US")} stitches · {design.threads.length} colours</Hint>
              <ol className="flex flex-col gap-1">
                {design.threads.map((t, i) => (
                  <li key={i} className="flex items-center gap-2 text-base"><span className="inline-block size-4 rounded-full border border-border" style={{ background: `rgb(${t.rgb.join(",")})` }} />{i + 1}. Janome {t.code} {t.name}</li>
                ))}
              </ol>
            </div>
          </div>
        ) : <EmptyState title="No embroidery file yet" description="Upload a .jef file to see it sewn and make its listing image and stitch-out video." />}
      </ToolWorkspace>
    </ToolLayout>
  );
}
