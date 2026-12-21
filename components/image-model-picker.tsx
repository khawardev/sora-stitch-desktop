"use client";
import { useId, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { NavModel } from "@/components/ui/icons";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { IMAGE_MODELS, IMAGE_QUALITIES, imageSettings, parseImageSettings, saveImageSettings, serverImageSettings, subscribeImageSettings } from "@/lib/image-model";

// The global image model and quality: one choice for every generated image in the app, saved in this browser.
export function ImageModelFields() {
  const settings = useSyncExternalStore(subscribeImageSettings, imageSettings, serverImageSettings);
  const id = useId();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-model`}>Image model</Label>
        <Select id={`${id}-model`} value={settings.model} onChange={e => saveImageSettings(parseImageSettings({ ...settings, model: e.target.value }))}>
          <option value="">Default (best per feature)</option>
          {IMAGE_MODELS.map(m => <option key={m.id} value={m.id}>{m.label} — {m.note}</option>)}
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-quality`}>Quality</Label>
        <Select id={`${id}-quality`} value={settings.quality} onChange={e => saveImageSettings(parseImageSettings({ ...settings, quality: e.target.value }))}>
          {IMAGE_QUALITIES.map(q => <option key={q.id} value={q.id}>{q.label}</option>)}
        </Select>
      </div>
      <p className="text-base text-muted-foreground">Used for artwork, listing photos, AI templates and bundles. Cheaper models and lower quality cost less but show less stitch detail.</p>
    </div>
  );
}

// The top bar's menu for the same setting, reachable from every page.
export function ImageModelMenu() {
  const settings = useSyncExternalStore(subscribeImageSettings, imageSettings, serverImageSettings);
  const label = IMAGE_MODELS.find(m => m.id === settings.model)?.label ?? "Default model";
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="nav" aria-label={`Image model: ${label}`} />}>
        <NavModel />
        <span className="hidden xl:inline">{label}</span>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" className="w-80 p-4"><ImageModelFields /></PopoverContent>
    </Popover>
  );
}
