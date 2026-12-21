"use client";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, LoadingButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState, Frame, FrameFooter, FrameHeader, FramePanel } from "@/components/ui/frame";
import { Check, Download, Eye, Refresh, Shield, Sparkles, Trash } from "@/components/ui/icons";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { List, ListRow } from "@/components/ui/list";
import { Tabs, tabPanelProps } from "@/components/ui/segmented";
import { Slider } from "@/components/ui/slider";
import { Alert } from "@/components/ui/status-alert";
import { Hint, ToolHeading, ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { downloadBlob } from "@/lib/image";
import type { ImageInspectReport, WatermarkFinding } from "@/lib/image-watermark";
import type { CleanMode } from "@/lib/image-watermark-server";
import { cn } from "@/lib/utils";
import { zipFiles } from "@/lib/zip";

type CleanedPayload = {
  blob: Blob;
  bytes: Uint8Array;
  url: string;
  fileName: string;
  mimeType: string;
  modeApplied: CleanMode;
  actions: string[];
  reportBefore: ImageInspectReport;
  reportAfter: ImageInspectReport;
  pixelPerturbed: boolean;
  residualRiskNote: string;
};

type QueueItem = {
  id: string;
  file: File;
  previewUrl: string;
  inspecting: boolean;
  cleaning: boolean;
  error: string;
  reportBefore: ImageInspectReport | null;
  cleaned: CleanedPayload | null;
  appliedSignature: string | null;
};

type PreviewTab = "compare" | "cleaned" | "original";
type ReportTab = "findings" | "verification";

const SUPPORTED_ACCEPT =
  "image/png,image/jpeg,image/webp,image/avif,image/heic,image/gif,image/bmp,image/tiff,image/svg+xml,.avif,.heic,.tif,.tiff,.svg";

const MODE_OPTIONS: { value: CleanMode; label: string; summary: string }[] = [
  {
    value: "pixel",
    label: "SynthID & Metadata scrub",
    summary: "Strips C2PA/EXIF/XMP and runs geometric warp, bilateral filter, 8×8 DCT spectral scrub, and resample cycle.",
  },
  {
    value: "metadata",
    label: "Strip metadata only (Lossless)",
    summary: "Drops C2PA, EXIF, XMP, IPTC, PNG text chunks, and trailing bytes with 0% pixel changes (leaves SynthID intact).",
  },
  {
    value: "rebuild",
    label: "Clean pixel rebuild",
    summary: "Decodes and re-encodes fresh image pixels without any container metadata or hidden chunks.",
  },
];

const INTENSITY_PRESETS: { value: number; label: string }[] = [
  { value: 0.2, label: "Light" },
  { value: 0.35, label: "Balanced" },
  { value: 0.5, label: "Strong" },
  { value: 0.7, label: "Max" },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function severityVariant(severity: WatermarkFinding["severity"]): "danger" | "warning" | "info" {
  if (severity === "confirmed") return "danger";
  if (severity === "probable") return "warning";
  return "info";
}

function settingsSignature(mode: CleanMode, autoOrient: boolean, stripIccProfile: boolean, pixelIntensity: number): string {
  return `${mode}:${autoOrient}:${stripIccProfile}:${mode === "pixel" ? pixelIntensity.toFixed(2) : "0"}`;
}

export function WatermarkRemoverStudio() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mode, setMode] = useState<CleanMode>("pixel");
  const [autoOrient, setAutoOrient] = useState(true);
  const [stripIccProfile, setStripIccProfile] = useState(false);
  const [pixelIntensity, setPixelIntensity] = useState(0.5);
  const [previewTab, setPreviewTab] = useState<PreviewTab>("compare");
  const [reportTab, setReportTab] = useState<ReportTab>("findings");
  const [splitPos, setSplitPos] = useState(50);
  const [batchBusy, setBatchBusy] = useState(false);
  const [globalError, setGlobalError] = useState("");
  const itemsRef = useRef<QueueItem[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
        if (item.cleaned) URL.revokeObjectURL(item.cleaned.url);
      }
    };
  }, []);

  const currentSignature = settingsSignature(mode, autoOrient, stripIccProfile, pixelIntensity);
  const activeItem = useMemo(
    () => items.find((i) => i.id === activeId) ?? items[0] ?? null,
    [items, activeId],
  );

  const cleanedCount = useMemo(() => items.filter((i) => Boolean(i.cleaned)).length, [items]);
  const isDirty = Boolean(activeItem?.cleaned && activeItem.appliedSignature !== currentSignature);

  function updateItem(id: string, patch: (item: QueueItem) => QueueItem) {
    setItems((prev) => prev.map((it) => (it.id === id ? patch(it) : it)));
  }

  async function inspectItem(id: string, file: File) {
    const form = new FormData();
    form.set("action", "inspect");
    form.set("file", file);
    try {
      const res = await fetch("/api/image-watermark", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not inspect image.");
      updateItem(id, (it) => ({ ...it, inspecting: false, reportBefore: data.report, error: "" }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not inspect image.";
      updateItem(id, (it) => ({ ...it, inspecting: false, error: msg }));
    }
  }

  function handleFiles(files: File[]) {
    setGlobalError("");
    const added: QueueItem[] = [];
    for (const file of files) {
      if (file.size > 25 * 1024 * 1024) {
        setGlobalError(`${file.name} is over 25 MB and was skipped.`);
        continue;
      }
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const previewUrl = URL.createObjectURL(file);
      added.push({
        id,
        file,
        previewUrl,
        inspecting: true,
        cleaning: false,
        error: "",
        reportBefore: null,
        cleaned: null,
        appliedSignature: null,
      });
    }
    if (!added.length) return;
    setItems((prev) => [...prev, ...added]);
    setActiveId((prev) => prev ?? added[0].id);
    for (const item of added) {
      void inspectItem(item.id, item.file);
    }
  }

  async function cleanSingle(item: QueueItem) {
    const sig = settingsSignature(mode, autoOrient, stripIccProfile, pixelIntensity);
    updateItem(item.id, (it) => ({ ...it, cleaning: true, error: "" }));

    const form = new FormData();
    form.set("action", "clean");
    form.set("file", item.file);
    form.set("mode", mode);
    form.set("autoOrient", String(autoOrient));
    form.set("stripIccProfile", String(stripIccProfile));
    form.set("pixelIntensity", String(pixelIntensity));

    try {
      const res = await fetch("/api/image-watermark", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not clean image.");

      const bytes = base64ToUint8Array(data.cleanedBase64);
      const blob = new Blob([new Uint8Array(bytes)], { type: data.mimeType });
      const url = URL.createObjectURL(blob);

      updateItem(item.id, (it) => {
        if (it.cleaned) URL.revokeObjectURL(it.cleaned.url);
        return {
          ...it,
          cleaning: false,
          error: "",
          reportBefore: data.reportBefore,
          appliedSignature: sig,
          cleaned: {
            blob,
            bytes,
            url,
            fileName: data.fileName,
            mimeType: data.mimeType,
            modeApplied: data.modeApplied,
            actions: data.actions,
            reportBefore: data.reportBefore,
            reportAfter: data.reportAfter,
            pixelPerturbed: Boolean(data.pixelPerturbed),
            residualRiskNote: data.residualRiskNote,
          },
        };
      });
      setPreviewTab("compare");
      setReportTab("verification");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not clean image.";
      updateItem(item.id, (it) => ({ ...it, cleaning: false, error: msg }));
    }
  }

  async function cleanAll() {
    if (!items.length) return;
    setBatchBusy(true);
    try {
      for (const item of items) {
        await cleanSingle(item);
      }
    } finally {
      setBatchBusy(false);
    }
  }

  function removeItem(id: string) {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        if (target.cleaned) URL.revokeObjectURL(target.cleaned.url);
      }
      const next = prev.filter((i) => i.id !== id);
      if (activeId === id) setActiveId(next[0]?.id ?? null);
      return next;
    });
  }

  function downloadAllZip() {
    const cleanedItems = items.filter((i): i is QueueItem & { cleaned: CleanedPayload } => Boolean(i.cleaned));
    if (!cleanedItems.length) return;
    const seen = new Map<string, number>();
    const entries = cleanedItems.map((it) => {
      const count = seen.get(it.cleaned.fileName) ?? 0;
      seen.set(it.cleaned.fileName, count + 1);
      const name = count === 0 ? it.cleaned.fileName : `${count}-${it.cleaned.fileName}`;
      return { name, data: it.cleaned.bytes };
    });
    downloadBlob(zipFiles(entries), "cleaned-images.zip");
  }

  const activeBefore = activeItem?.cleaned?.reportBefore ?? activeItem?.reportBefore ?? null;
  const activeAfter = activeItem?.cleaned?.reportAfter ?? null;
  const bytesDelta = activeBefore && activeAfter ? activeBefore.byteLength - activeAfter.byteLength : 0;

  return (
    <ToolLayout columns="page">
      <ToolHeading
        title="Image watermark remover"
        description="Inspect and strip C2PA Content Credentials, EXIF, XMP, IPTC, AI generator tags, and optional pixel signals from images."
      >
        {activeItem ? (
          <div className="flex flex-wrap items-center gap-2">
            <LoadingButton
              loading={activeItem.cleaning}
              disabled={activeItem.inspecting}
              variant={activeItem.cleaned && !isDirty ? "outline" : "default"}
              onClick={() => void cleanSingle(activeItem)}
            >
              {activeItem.cleaned ? <Refresh /> : <Shield />}
              {activeItem.cleaned ? (isDirty ? "Re-apply settings" : "Re-clean image") : "Apply to image"}
            </LoadingButton>
            {activeItem.cleaned ? (
              <Button onClick={() => downloadBlob(activeItem.cleaned!.blob, activeItem.cleaned!.fileName)}>
                <Download />Download image
              </Button>
            ) : null}
          </div>
        ) : null}
      </ToolHeading>
      <ToolSidebar>
        <ToolPanel title="1. Upload image" meta={items.length ? `${items.length} loaded` : null}>
          <ImageDropzone
            id="watermark-image-upload"
            image={activeItem?.previewUrl ?? null}
            label="Upload image(s)"
            replaceLabel="Add more images"
            accept={SUPPORTED_ACCEPT}
            hint="PNG, JPEG, WebP, AVIF, HEIC, GIF, BMP, TIFF, SVG · up to 25 MB"
            onFiles={handleFiles}
          />
          {items.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              className="self-end"
              onClick={() => {
                for (const it of items) {
                  URL.revokeObjectURL(it.previewUrl);
                  if (it.cleaned) URL.revokeObjectURL(it.cleaned.url);
                }
                setItems([]);
                setActiveId(null);
              }}
            >
              <Trash />Clear all
            </Button>
          ) : null}
        </ToolPanel>

        <ToolPanel title="2. Cleaning mode">
          <div className="grid gap-2">
            {MODE_OPTIONS.map((opt) => {
              const selected = mode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setMode(opt.value)}
                  className={cn(
                    "grid gap-1 rounded-control border p-3 text-left transition-colors cursor-pointer",
                    selected ? "border-foreground bg-secondary shadow-lift" : "border-border bg-panel hover:bg-panel-hover",
                  )}
                >
                  <span className="text-base font-medium">{opt.label}</span>
                  <span className="text-sm text-muted-foreground">{opt.summary}</span>
                </button>
              );
            })}
          </div>

          {mode === "pixel" ? (
            <div className="grid gap-2 pt-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">Perturbation intensity</span>
                <span className="tabular-nums text-muted-foreground">{pixelIntensity.toFixed(2)}</span>
              </div>
              <Slider
                value={pixelIntensity}
                min={0.1}
                max={0.7}
                step={0.05}
                aria-label="Perturbation intensity"
                onValueChange={(v) => setPixelIntensity(typeof v === "number" ? v : v[0] ?? 0.25)}
              />
              <div className="flex flex-wrap gap-1.5">
                {INTENSITY_PRESETS.map((preset) => (
                  <Button
                    key={preset.value}
                    type="button"
                    size="pill"
                    variant={Math.abs(pixelIntensity - preset.value) < 0.01 ? "default" : "outline"}
                    onClick={() => setPixelIntensity(preset.value)}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
              <Hint>Higher intensity increases geometric warp and spectral DCT scrubbing to better disrupt SynthID, with minor texture softening at Max.</Hint>
            </div>
          ) : (
            <Hint className="pt-2">
              {mode === "metadata"
                ? "Lossless mode removes Content Credentials (C2PA) and EXIF only. To attack pixel watermarks like SynthID, choose SynthID & Metadata scrub."
                : "Clean rebuild strips container chunks without geometric or spectral SynthID scrubbing."}
            </Hint>
          )}

          <div className="grid gap-3 pt-2">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
              <Checkbox checked={autoOrient} onCheckedChange={(v) => setAutoOrient(Boolean(v))} className="mt-0.5" />
              <span>
                <span className="font-medium">Bake EXIF orientation upright</span>
                <span className="block text-muted-foreground">Rotates pixels before dropping EXIF so photos stay upright.</span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
              <Checkbox checked={stripIccProfile} onCheckedChange={(v) => setStripIccProfile(Boolean(v))} className="mt-0.5" />
              <span>
                <span className="font-medium">Also strip ICC color profile</span>
                <span className="block text-muted-foreground">Off by default to preserve wide-gamut colors.</span>
              </span>
            </label>
          </div>
        </ToolPanel>

        <ToolPanel title="3. Apply & export">
          <LoadingButton
            loading={batchBusy || Boolean(activeItem?.cleaning)}
            disabled={!items.length}
            fullWidth
            size="lg"
            onClick={() => void cleanAll()}
          >
            <Sparkles />
            {items.length > 1 ? `Apply to all (${items.length})` : isDirty ? "Re-apply to image" : "Apply to image"}
          </LoadingButton>
          {cleanedCount > 1 ? (
            <Button variant="outline" fullWidth onClick={downloadAllZip}>
              <Download />Download all ({cleanedCount} .zip)
            </Button>
          ) : null}
          {activeItem?.cleaned ? (
            <Button
              variant="outline"
              fullWidth
              onClick={() => downloadBlob(activeItem.cleaned!.blob, activeItem.cleaned!.fileName)}
            >
              <Download />Download cleaned image
            </Button>
          ) : null}
        </ToolPanel>
      </ToolSidebar>

      <ToolWorkspace>

        {globalError ? <Alert variant="error" onDismiss={() => setGlobalError("")}>{globalError}</Alert> : null}
        {activeItem?.error ? <Alert variant="error">{activeItem.error}</Alert> : null}

        {items.length > 1 ? (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {items.map((item) => {
              const selected = item.id === activeItem?.id;
              return (
                <div
                  key={item.id}
                  className={cn(
                    "flex shrink-0 items-center gap-2.5 rounded-panel border bg-panel p-2 pr-3 shadow-panel transition-colors",
                    selected ? "border-foreground" : "border-border",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(item.id)}
                    className="flex cursor-pointer items-center gap-2.5 text-left"
                  >
                    <Image
                      src={item.cleaned?.url ?? item.previewUrl}
                      alt={item.file.name}
                      width={40}
                      height={40}
                      unoptimized
                      className="size-10 rounded-md object-cover"
                    />
                    <div className="grid max-w-36">
                      <span className="truncate text-sm font-medium">{item.file.name}</span>
                      <span className="text-sm text-muted-foreground">
                        {item.cleaned ? "Cleaned" : item.inspecting ? "Inspecting…" : "Ready"}
                      </span>
                    </div>
                  </button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove ${item.file.name}`}
                    onClick={() => removeItem(item.id)}
                  >
                    <Trash />
                  </Button>
                </div>
              );
            })}
          </div>
        ) : null}

        {!activeItem ? (
          <Frame>
            <FrameHeader title="No image loaded">
              <Badge variant="outline">PNG · JPEG · WebP · AVIF · GIF · BMP · TIFF · SVG</Badge>
            </FrameHeader>
            <FramePanel>
              <EmptyState
                title="Upload an image to inspect & clean"
                description="Drop any image on the left panel to scan for C2PA manifests, EXIF, XMP, AI prompt chunks, and strip them before downloading."
                action={
                  <Button variant="outline" onClick={() => document.getElementById("watermark-image-upload")?.click()}>
                    Choose image
                  </Button>
                }
              />
            </FramePanel>
          </Frame>
        ) : (
          <>
            <Frame>
              <FrameHeader
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span>{activeItem.cleaned ? activeItem.cleaned.fileName : activeItem.file.name}</span>
                    {activeBefore ? (
                      <Badge variant="count">
                        {activeBefore.format.toUpperCase()}
                        {activeBefore.width && activeBefore.height ? ` · ${activeBefore.width}×${activeBefore.height}` : ""}
                      </Badge>
                    ) : null}
                  </span>
                }
              >
                {activeItem.cleaned ? (
                  activeAfter && !activeAfter.hasMetadata ? (
                    <Badge variant="success" icon={<Check size={14} />}>Verified clean</Badge>
                  ) : (
                    <Badge variant="warning">Partial clean</Badge>
                  )
                ) : activeBefore?.suspicious ? (
                  <Badge variant="danger">{activeBefore.hasC2pa ? "C2PA detected" : "AI provenance detected"}</Badge>
                ) : activeBefore?.hasMetadata ? (
                  <Badge variant="info">{activeBefore.findings.length} metadata item(s)</Badge>
                ) : activeBefore ? (
                  <Badge variant="success">No metadata detected</Badge>
                ) : (
                  <Badge variant="outline">Inspecting…</Badge>
                )}
              </FrameHeader>

              <FramePanel>
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {activeItem.cleaned ? (
                      <Tabs
                        id="watermark-preview"
                        value={previewTab}
                        onValueChange={setPreviewTab}
                        items={[
                          { value: "compare", label: "Compare", icon: <Eye /> },
                          { value: "cleaned", label: "Cleaned" },
                          { value: "original", label: "Original" },
                        ]}
                      />
                    ) : (
                      <span className="text-sm font-medium text-muted-foreground">Original image preview</span>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-sm tabular-nums text-muted-foreground">
                      <span>Before: {formatBytes(activeBefore?.byteLength ?? activeItem.file.size)}</span>
                      {activeAfter ? (
                        <span>
                          After: {formatBytes(activeAfter.byteLength)}
                          {bytesDelta > 0 ? ` (−${formatBytes(bytesDelta)} stripped)` : ""}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {activeItem.cleaned && previewTab === "compare" ? (
                    <div className="grid gap-3">
                      <div className="relative mx-auto flex max-h-[480px] w-full items-center justify-center overflow-hidden rounded-control border bg-muted/40 p-2">
                        <div className="relative inline-block max-h-[456px] max-w-full overflow-hidden">
                          <Image
                            src={activeItem.cleaned.url}
                            alt="Cleaned image"
                            width={activeAfter?.width ?? activeBefore?.width ?? 1024}
                            height={activeAfter?.height ?? activeBefore?.height ?? 1024}
                            unoptimized
                            className="block max-h-[456px] w-auto max-w-full object-contain select-none"
                          />
                          <div
                            className="pointer-events-none absolute inset-0 overflow-hidden"
                            style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
                          >
                            <Image
                              src={activeItem.previewUrl}
                              alt="Original image"
                              width={activeBefore?.width ?? 1024}
                              height={activeBefore?.height ?? 1024}
                              unoptimized
                              className="block max-h-[456px] w-auto max-w-full object-contain select-none"
                            />
                          </div>
                          <div
                            aria-hidden
                            className="pointer-events-none absolute inset-y-0 w-0.5 bg-foreground shadow-sm"
                            style={{ left: `${splitPos}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-medium text-muted-foreground">Original</span>
                        <Slider
                          value={splitPos}
                          min={0}
                          max={100}
                          step={1}
                          aria-label="Before and after split comparison"
                          onValueChange={(v) => setSplitPos(typeof v === "number" ? v : v[0] ?? 50)}
                        />
                        <span className="text-sm font-medium text-muted-foreground">Cleaned</span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex max-h-[480px] items-center justify-center overflow-hidden rounded-control border bg-muted/40 p-3">
                      <Image
                        src={activeItem.cleaned && previewTab === "cleaned" ? activeItem.cleaned.url : activeItem.previewUrl}
                        alt={activeItem.file.name}
                        width={activeBefore?.width ?? 1024}
                        height={activeBefore?.height ?? 1024}
                        unoptimized
                        className="max-h-[456px] w-auto max-w-full object-contain"
                      />
                    </div>
                  )}
                </div>
              </FramePanel>

              <FrameFooter>
                <span>
                  {activeItem.cleaned
                    ? `Mode: ${MODE_OPTIONS.find((m) => m.value === activeItem.cleaned?.modeApplied)?.label}`
                    : "Click Apply to image to run watermark & metadata removal"}
                </span>
                <span>{isDirty ? "Settings changed — click Re-apply" : activeItem.cleaned ? "Ready to download" : "Inspected"}</span>
              </FrameFooter>
            </Frame>

            <Frame>
              <FrameHeader title="Inspection & verification">
                <Tabs
                  id="watermark-report"
                  value={reportTab}
                  onValueChange={setReportTab}
                  items={[
                    { value: "findings", label: `Detected marks (${activeBefore?.findings.length ?? 0})` },
                    { value: "verification", label: "Actions & verification" },
                  ]}
                />
              </FrameHeader>

              <FramePanel flush>
                {reportTab === "findings" ? (
                  <div {...tabPanelProps("watermark-report", "findings")}>
                    {!activeBefore ? (
                      <div className="p-4 text-muted-foreground">Scanning image container…</div>
                    ) : activeBefore.findings.length === 0 ? (
                      <div className="p-4">
                        <Alert variant="success">
                          No C2PA manifests, EXIF, XMP, IPTC, or AI generator tags were found in the original file container. You can still run Clean pixel rebuild or Pixel hygiene if desired.
                        </Alert>
                      </div>
                    ) : (
                      <List>
                        {activeBefore.findings.map((finding) => (
                          <ListRow
                            key={finding.id}
                            title={finding.summary}
                            sub={
                              <span className="grid gap-0.5">
                                <span>{finding.source}</span>
                                {finding.detail ? <span className="break-all text-sm opacity-80">{finding.detail}</span> : null}
                              </span>
                            }
                            trailing={<Badge variant={severityVariant(finding.severity)}>{finding.severity}</Badge>}
                          />
                        ))}
                      </List>
                    )}
                  </div>
                ) : (
                  <div {...tabPanelProps("watermark-report", "verification")} className="grid gap-4 p-4">
                    {!activeItem.cleaned ? (
                      <Alert variant="info">
                        Apply a cleaning mode to generate the cleaned image and verify that all metadata markers are removed.
                      </Alert>
                    ) : (
                      <>
                        <Alert variant={activeAfter && !activeAfter.hasMetadata ? "success" : "info"}>
                          {activeAfter && !activeAfter.hasMetadata
                            ? "Post-clean verification passed: 0 metadata, C2PA, EXIF, XMP, or AI text chunks remain in the output file."
                            : `Post-clean scan found ${activeAfter?.findings.length ?? 0} remaining metadata item(s). Try Clean pixel rebuild to purge embedded items.`}
                        </Alert>

                        <div className="grid gap-2">
                          <h3 className="text-base font-medium">Applied operations</h3>
                          <ul className="grid gap-1.5 text-sm text-muted-foreground">
                            {activeItem.cleaned.actions.map((action, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className="mt-0.5 text-success">•</span>
                                <span>{action}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <Alert variant="info">{activeItem.cleaned.residualRiskNote}</Alert>
                      </>
                    )}
                  </div>
                )}
              </FramePanel>
            </Frame>
          </>
        )}
      </ToolWorkspace>
    </ToolLayout>
  );
}
