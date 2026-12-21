"use client";
import { useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Close as X, Download, Sparkles } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { LISTING_DISPLAYS, type ListingDisplay } from "@/lib/ai-mockup-prompt";
import { aiBundleJpeg, aiMockupJpeg, aiMockupState, isStopped, stopAiMockups, subscribeAiMockup } from "@/lib/ai-mockup";
import { downloadBlob } from "@/lib/image";
import { safeFilename } from "@/lib/pattern";
import type { Pattern } from "@/lib/types";

// The AI listing photo of the chart being edited, the listing's first image. It is made only on request, since each
// one costs a generation. Its state is shared (lib/ai-mockup), so generation carries on while the user keeps working.
// Templates from uploaded images, one or many at a time, live on their own page (/templates).
// A multi-design listing (a bundle) gets one photo of every design in a grid of small hoops instead.
export function AiPhotoPanel({ pattern, designs = [], disabled, onError }: { pattern: Pattern | null; designs?: Pattern[]; disabled: boolean; onError: (message: string) => void }) {
  const { generating, photo, bundle } = useSyncExternalStore(subscribeAiMockup, aiMockupState, aiMockupState);
  // The hero (slot 1) should show the pattern in use, so a styled scene is the default rather than the plain wall frame.
  const [display, setDisplay] = useState<ListingDisplay>("scene");
  const isBundle = designs.length > 1 && designs.every(d => d.cells.some(c => c >= 0));
  const chartPhoto = photo && !photo.artwork ? photo : null;
  async function fromChart() {
    if (!pattern) return;
    try { await aiMockupJpeg(pattern, { fresh: chartPhoto?.pattern === pattern, display }); }
    catch (e) { if (!isStopped(e)) onError(e instanceof Error ? e.message : "The AI photo could not be created. Please retry."); }
  }
  const working = generating > 0;
  const stop = working ? <Button variant="outline" fullWidth onClick={stopAiMockups}><X />Stop generating</Button> : null;
  const outdated = Boolean(chartPhoto && chartPhoto.pattern !== pattern);
  if (isBundle) {
    const current = bundle && bundle.designs.length === designs.length && bundle.designs.every((d, i) => d === designs[i]);
    const fromBundle = async () => {
      try { await aiBundleJpeg(designs, { fresh: Boolean(current) }); }
      catch (e) { if (!isStopped(e)) onError(e instanceof Error ? e.message : "The bundle photo could not be created. Please retry."); }
    };
    return (
      <div className="flex flex-col gap-2">
        <span className="text-base font-medium">Bundle photo · {designs.length} designs</span>
        {bundle && !working ? <Image src={bundle.url} width={720} height={720} unoptimized alt={`Bundle of ${bundle.designs.length} cross stitch designs in hoops`} className="h-auto w-full rounded-lg" /> : null}
        {bundle && !current && !working ? <p className="text-base text-muted-foreground">From an earlier version of the bundle.</p> : null}
        {working ? <p className="text-base text-muted-foreground">Generating… about 2–3 minutes.</p> : null}
        {stop}
        <Button variant="outline" fullWidth disabled={disabled || working} onClick={fromBundle}><Sparkles />{current ? "Generate again" : "Generate bundle photo"}</Button>
        {bundle && !working ? <Button variant="outline" fullWidth onClick={() => downloadBlob(bundle.blob, "bundle-ai-photo.jpg")}><Download />Download bundle photo</Button> : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <span className="text-base font-medium">AI listing photo · slot 1 hero</span>
      <Select aria-label="Photo style" value={display} disabled={working} onChange={e => setDisplay(e.target.value as ListingDisplay)}>
        {LISTING_DISPLAYS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </Select>
      {chartPhoto && !working ? <Image src={chartPhoto.url} width={720} height={720} unoptimized alt={`${chartPhoto.pattern.title} stitched and framed in a styled AI photo`} className="h-auto w-full rounded-lg" /> : null}
      {outdated && !working ? <p className="text-base text-muted-foreground">From an earlier version of the chart.</p> : null}
      {working ? <p className="text-base text-muted-foreground">Generating… about 2 minutes.</p> : null}
      {stop}
      {pattern ? (
        <Button variant="outline" fullWidth disabled={disabled || working} onClick={fromChart}>
          <Sparkles />
          {chartPhoto && !outdated ? "Generate again" : "Generate AI photo"}
        </Button>
      ) : null}
      {chartPhoto && !working ? (
        <Button variant="outline" fullWidth onClick={() => downloadBlob(chartPhoto.blob, `${safeFilename(chartPhoto.pattern.title)}-ai-photo.jpg`)}>
          <Download />
          Download AI photo
        </Button>
      ) : null}
      <Button asChild variant="ghost" size="sm" fullWidth><Link href="/templates">Templates from your images <ArrowRight size={15} /></Link></Button>
    </div>
  );
}
