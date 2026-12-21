"use client";
import { useRef, useState } from "react";
import Image from "next/image";
import { Close as X } from "@/components/ui/icons";
import { EmbroideryFiles } from "@/components/embroidery-files";
import { TemplateManager, TemplateMockupPanel, useTemplates } from "@/components/template-mockups";
import { EMBROIDERY_TABS, tabValues } from "@/lib/navigation";
import { useTabParam } from "@/lib/use-tab-param";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Alert } from "@/components/ui/status-alert";
import { Hint, ToolHeading, ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { readFile } from "@/lib/image";
import { cutBackdrop } from "@/lib/pattern";

// Embroidery mockups: its own template catalog (hoops, tees, hoodies, totes, caps…) and designs placed as they are,
// never charted into stitches. Same store, renderer and MCP tools as the cross-stitch templates, with kind "embroidery".
type Design = { id: number; title: string; image: string };

// A design without transparency gets its plain white/light backdrop cut away, so only the embroidery lands on the item.
async function designImage(source: string) {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => { const i = new window.Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error("could not be opened.")); i.src = source; });
  const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h);
  if (pixels.data.some((v, i) => i % 4 === 3 && v < 250)) return canvas.toDataURL("image/png");
  pixels.data.set(cutBackdrop(pixels.data, w, h));
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL("image/png");
}

export function EmbroideryStudio() {
  const { templates, error: loadError, reload } = useTemplates("embroidery");
  const [designs, setDesigns] = useState<Design[]>([]);
  const [error, setError] = useState("");
  const [mode, setMode] = useTabParam<"mockups" | "files">(tabValues(EMBROIDERY_TABS));
  const seq = useRef(0);
  async function pick(files: File[]) {
    setError("");
    for (const file of files) {
      try { const image = await designImage(await readFile(file)); setDesigns(old => [...old, { id: ++seq.current, title: file.name.replace(/\.[^.]+$/, ""), image }]); }
      catch (e) { setError(`${file.name}: ${e instanceof Error ? e.message : "could not be opened."}`); }
    }
  }
  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto w-full max-w-[1080px] px-4 pt-4 min-[1000px]:px-8 min-[1000px]:pt-8">
        <ToolHeading title="Embroidery mockups" description="Place embroidery designs on hoops, tees, hoodies, totes and caps." />
      </div>
      {/* Both tabs stay mounted, so an uploaded file or design list survives switching. */}
      <div hidden={mode !== "files"}><EmbroideryFiles onUseInMockups={d => { setDesigns(old => [...old, { id: ++seq.current, ...d }]); setMode("mockups"); }} /></div>
      <div hidden={mode !== "mockups"}>
        <ToolLayout columns="page" className="pt-3 min-[1000px]:pt-4">
          <ToolSidebar aria-label="Embroidery designs">
            <ToolPanel title="Designs">
              <ImageDropzone id="embroidery-design" label="Upload embroidery designs" replaceLabel="Upload more" onFiles={files => void pick(files)} />
              {designs.length ? <div className="grid grid-cols-4 gap-1.5">{designs.map(d => (
                <figure key={d.id} className="relative aspect-square rounded-sm border bg-card">
                  <Image src={d.image} alt={d.title} width={120} height={120} unoptimized className="size-full object-contain p-1" />
                  <button type="button" onClick={() => setDesigns(old => old.filter(x => x.id !== d.id))} aria-label={`Remove ${d.title}`} className="absolute -top-1.5 -right-1.5 grid size-5.5 cursor-pointer place-items-center rounded-full border bg-card"><X size={14} /></button>
                </figure>
              ))}</div> : null}
              <Hint>Designs are placed as they are (a transparent PNG works best; a plain white background is removed).</Hint>
            </ToolPanel>
            <ToolPanel title="Mockups"><TemplateMockupPanel kind="embroidery" designs={designs} templates={templates} reload={reload} onError={setError} /></ToolPanel>
          </ToolSidebar>
          <ToolWorkspace aria-label="Embroidery templates">
            {error || loadError ? <Alert variant="error" onDismiss={() => setError("")}>{error || loadError}</Alert> : null}
            <TemplateManager kind="embroidery" templates={templates} reload={reload} />
          </ToolWorkspace>
        </ToolLayout>
      </div>
    </div>
  );
}
