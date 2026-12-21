"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import { Download } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { downloadBlob } from "@/lib/image";
import { loadMockupTextures, MOCKUP_GROUPS, MOCKUP_SCENES, mockupJpeg, renderMockup, type MockupSceneId } from "@/lib/mockup";
import { safeFilename } from "@/lib/pattern";
import type { Pattern } from "@/lib/types";

// Listing photo of the current chart stitched into a frame or hoop; re-renders whenever the chart changes.
// `source`: the photo the chart came from, shown on the cover templates' "your photo" card.
export function MockupPanel({ pattern, source, disabled, onError }: { pattern: Pattern; source?: string | null; disabled: boolean; onError: (message: string) => void }) {
  const [scene, setScene] = useState<MockupSceneId>(MOCKUP_SCENES[0].id);
  const [preview, setPreview] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ src: string; image: HTMLImageElement } | null>(null);
  const photo = source && loaded?.src === source ? loaded.image : undefined;
  useEffect(() => {
    if (!source) return;
    let live = true;
    const image = new window.Image();
    image.crossOrigin = "anonymous";
    image.onload = () => { if (live) setLoaded({ src: source, image }); };
    image.src = source;
    return () => { live = false; };
  }, [source]);
  // A photo from another site can taint the canvas; the cover then renders without its photo card.
  const render = (size: number) => { try { const c = renderMockup(pattern, scene, size, { photo }); c.toDataURL("image/jpeg", 0.1); return c; } catch { return renderMockup(pattern, scene, size); } };
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => void loadMockupTextures().then(() => {
      if (!live) return;
      try { setPreview(render(720).toDataURL("image/jpeg", 0.88)); }
      catch { setPreview(null); }
    }), 250);
    return () => { live = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pattern, scene, photo]);
  async function download() {
    try { downloadBlob(await mockupJpeg(pattern, scene, 2000, render), `${safeFilename(pattern.title)}-${scene}.jpg`); }
    catch (e) { onError(e instanceof Error ? e.message : "Could not create the mockup image."); }
  }
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-2 text-base font-medium">
        Listing mockup
        <Select value={scene} disabled={disabled} onChange={e => setScene(e.target.value as MockupSceneId)}>
          {MOCKUP_GROUPS.map(group => (
            <optgroup key={group.label} label={group.label}>
              {group.ids.map(id => <option key={id} value={id}>{MOCKUP_SCENES.find(item => item.id === id)?.label}</option>)}
            </optgroup>
          ))}
        </Select>
      </label>
      {preview ? <Image src={preview} width={720} height={720} unoptimized alt={`${pattern.title} stitched in a ${MOCKUP_SCENES.find(item => item.id === scene)?.label.toLowerCase()}`} className="h-auto w-full rounded-lg" /> : null}
      <Button variant="outline" fullWidth disabled={disabled || !preview} onClick={download}>
        <Download />
        Download mockup
      </Button>
    </div>
  );
}
