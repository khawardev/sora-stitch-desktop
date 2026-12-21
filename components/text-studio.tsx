"use client";
import { choice } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Edit as Pencil } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { ElasticSlider } from "@/components/ui/elastic-slider";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { Tabs, tabPanelProps } from "@/components/ui/segmented";
import { Alert } from "@/components/ui/status-alert";
import { Hint, ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { PENDING_PATTERN_KEY } from "@/components/save-to-account";
import { ThreadPicker } from "./thread-picker";
import { downloadBlob } from "@/lib/image";
import { createPatternPdf, pdfFilename } from "@/lib/pdf";
import { drawPattern } from "@/lib/render";
import { fontTextMask, MIN_OUTLINE_HEIGHT, TEXT_FONTS } from "@/lib/text-fonts";
import { composeText, schemeThreads, TEXT_SCHEMES, type TextBorder, type TextEffect } from "@/lib/text-pattern";
import type { Pattern, Thread } from "@/lib/types";

// Cross-stitch text generator: type, pick a font and size, colours, border and effect; see it stitched; download the PDF
// or open the chart in the editor.
type Tab = "letters" | "colors" | "border" | "fabric";
type Role = "text" | "border" | "effect";
const FABRICS = [{ label: "White", hex: "#ffffff" }, { label: "Antique white", hex: "#f6efe2" }, { label: "Cream", hex: "#efe3c8" }, { label: "Light grey", hex: "#e4e4e0" }, { label: "Black", hex: "#2b2b2b" }];
const COUNTS = [11, 14, 16, 18, 20, 22, 25, 28];
const BORDERS: { value: TextBorder; label: string }[] = [{ value: "none", label: "None" }, { value: "square", label: "Square" }, { value: "double", label: "Double" }, { value: "rounded", label: "Rounded" }, { value: "oval", label: "Oval" }, { value: "circle", label: "Circle" }, { value: "heart", label: "Heart" }];
const message = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";

function Range({ label, value, min, max, step = 1, onChange, disabled }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className={disabled ? "opacity-50" : ""}>
      <div className="flex items-center justify-between text-sm font-medium"><span>{label}</span>
        <input type="number" className="h-7 w-16 rounded-sm bg-muted px-1 text-center text-sm tabular-nums" min={min} max={max} step={step} value={value} disabled={disabled} aria-label={label}
          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n))); }} />
      </div>
      <div className="my-2"><ElasticSlider min={min} max={max} step={step} value={value} onValueChange={onChange} disabled={disabled} aria-label={label} /></div>
    </div>
  );
}

export function TextStudio() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("letters");
  const [text, setText] = useState("Hello world");
  const [fontId, setFontId] = useState("slab");
  const [height, setHeight] = useState(16), [thickness, setThickness] = useState(50), [letterSpacing, setLetterSpacing] = useState(0), [lineSpacing, setLineSpacing] = useState(3);
  const [scheme, setScheme] = useState(TEXT_SCHEMES[0].name);
  const [threads, setThreads] = useState<Record<Role, Thread>>(() => { const [text, border, effect] = schemeThreads(TEXT_SCHEMES[0].codes); return { text, border, effect }; });
  const [picker, setPicker] = useState<Role | null>(null);
  const [border, setBorder] = useState<TextBorder>("none"), [padding, setPadding] = useState(1), [effect, setEffect] = useState<TextEffect>("none");
  const [fabricCount, setFabricCount] = useState(14), [fabric, setFabric] = useState(FABRICS[0].hex), [units, setUnits] = useState<"in" | "cm">("in");
  const [view, setView] = useState<"fabric" | "chart">("fabric"), [zoom, setZoom] = useState(10);
  const [pattern, setPattern] = useState<Pattern | null>(null), [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const font = TEXT_FONTS.find(f => f.id === fontId) ?? TEXT_FONTS[0];

  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      try {
        if (!text.trim()) { setPattern(null); return; }
        const mask = await fontTextMask(text, font, { height, thickness, letterSpacing, lineSpacing });
        const next = composeText(mask, { border, padding, effect, text: threads.text, borderThread: threads.border, effectThread: threads.effect, title: text, fabricCount });
        if (live) { setPattern(next); setError(""); }
      } catch (e) { if (live) { setPattern(null); setError(message(e)); } }
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [text, font, height, thickness, letterSpacing, lineSpacing, border, padding, effect, threads, fabricCount]);

  useEffect(() => {
    const c = canvas.current; if (!c || !pattern) return;
    const dpr = window.devicePixelRatio || 1, w = pattern.width * zoom + 56, h = pattern.height * zoom + 56;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = `${w}px`; c.style.height = `${h}px`;
    const ctx = c.getContext("2d")!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPattern(ctx, pattern, zoom, view === "fabric" ? "stitches" : "symbols", view === "chart", view === "fabric" ? fabric : "#ffffff", undefined, dpr);
  }, [pattern, zoom, view, fabric]);

  function pickScheme(name: string) {
    const s = TEXT_SCHEMES.find(x => x.name === name)!, [text, border, effect] = schemeThreads(s.codes);
    setScheme(name); setThreads({ text, border, effect });
  }
  function downloadPdf() {
    if (!pattern) return;
    try { downloadBlob(createPatternPdf(pattern).output("blob"), pdfFilename(pattern)); } catch (e) { setError(message(e)); }
  }
  function openInEditor() {
    if (!pattern) return;
    // The editor picks this up on load (components/studio.tsx), like a pattern opened from My patterns.
    sessionStorage.setItem(PENDING_PATTERN_KEY, JSON.stringify({ id: null, pattern }));
    router.push("/studio");
  }

  const per = units === "in" ? 1 : 2.54, size = pattern ? `${(pattern.width / fabricCount * per).toFixed(1)} × ${(pattern.height / fabricCount * per).toFixed(1)} ${units}` : "";
  const roles: { role: Role; label: string; off?: boolean }[] = [{ role: "text", label: "Lettering" }, { role: "border", label: "Border", off: border === "none" }, { role: "effect", label: "Effect", off: effect === "none" }];
  return (
    <ToolLayout columns="aside" fill>
      <ToolWorkspace canvas>
        <div className="flex flex-wrap items-center gap-2 p-2">
          <Tabs id="text-view" value={view} onValueChange={setView} items={[{ value: "fabric", label: "On fabric" }, { value: "chart", label: "Chart" }]} />
          <span className="text-sm text-muted-foreground" role="status">{pattern ? `Lettering ${pattern.width} × ${pattern.height} stitches · ${size} on ${fabricCount} count` : ""}</span>
          <label className="ml-auto flex w-40 items-center gap-2 text-sm text-muted-foreground">Zoom<ElasticSlider min={3} max={24} step={1} value={zoom} onValueChange={setZoom} aria-label="Zoom" /></label>
        </div>
        {error ? <Alert variant="error" onDismiss={() => setError("")}>{error}</Alert> : null}
        <div {...tabPanelProps("text-view", view)} className="grid min-h-0 flex-1 place-items-center overflow-auto rounded-panel bg-panel p-3">
          {pattern ? <canvas ref={canvas} aria-label={`Cross-stitch chart of “${text}”`} /> : <Hint>Type some text to see it stitched.</Hint>}
        </div>
      </ToolWorkspace>

      <ToolSidebar>
        <ToolPanel>
          <Tabs id="text-tab" value={tab} onValueChange={setTab} items={[{ value: "letters", label: "Letters" }, { value: "colors", label: "Colors" }, { value: "border", label: "Border & effect" }, { value: "fabric", label: "Fabric" }]} />
          <div {...tabPanelProps("text-tab", tab)} className="flex flex-col gap-3 pt-2">
            {tab === "letters" ? (
              <>
                <label className="grid gap-1 text-sm font-medium">Text
                  <textarea value={text} maxLength={200} rows={3} onChange={e => setText(e.target.value)} className="rounded-control border bg-card p-2 text-base" />
                </label>
                <label className="grid gap-1 text-sm font-medium">Font
                  <Select value={fontId} onChange={e => setFontId(e.target.value)}>{TEXT_FONTS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}</Select>
                </label>
                <Range label="Capital height (squares)" value={height} min={5} max={80} onChange={setHeight} />
                <Range label="Thickness" value={thickness} min={0} max={100} onChange={setThickness} disabled={Boolean(font.pixel) || height < MIN_OUTLINE_HEIGHT} />
                <Range label="Letter spacing" value={letterSpacing} min={-2} max={10} onChange={setLetterSpacing} />
                <Range label="Line spacing" value={lineSpacing} min={0} max={20} onChange={setLineSpacing} disabled={!text.includes("\n")} />
                <Hint>{!font.pixel && height < MIN_OUTLINE_HEIGHT ? `Under ${MIN_OUTLINE_HEIGHT} squares tall the crisp pixel font is used; ${font.label} needs ${MIN_OUTLINE_HEIGHT}+.` : font.pixel ? "Pixel fonts stay crisp at small sizes; height snaps to whole font pixels." : "Height is how many squares tall the capital letters are. Script and serif fonts stay readable from about 14 squares."}</Hint>
              </>
            ) : null}
            {tab === "colors" ? (
              <>
                <p className="text-sm font-medium">Color scheme: <span className="font-normal">{scheme}</span></p>
                <div className="grid grid-cols-2 gap-2">
                  {TEXT_SCHEMES.map(s => (
                    <button key={s.name} type="button" onClick={() => pickScheme(s.name)} className={`cursor-pointer rounded-control border p-2 text-left text-xs ${choice(scheme === s.name)}`}>
                      <span className="mb-1 flex h-2.5 overflow-hidden rounded-full">{schemeThreads(s.codes).map(t => <span key={t.code} className="flex-1" style={{ background: t.hex }} />)}</span>{s.name}
                    </button>
                  ))}
                </div>
                {roles.map(({ role, label, off }) => (
                  <div key={role} className={`relative flex items-center justify-between text-sm ${off ? "opacity-50" : ""}`}>
                    <span>{label}</span>
                    <button type="button" className="flex cursor-pointer items-center gap-2 text-muted-foreground" onClick={() => setPicker(picker === role ? null : role)} title={threads[role].name}>
                      DMC {threads[role].code}<span className="size-6 rounded-sm border" style={{ background: threads[role].hex }} />
                    </button>
                    {picker === role ? <ThreadPicker className="absolute top-[calc(100%+8px)] left-0 z-10 w-full" current={threads[role]} used={Object.values(threads)} help={`Thread for the ${label.toLowerCase()}.`} onChoose={t => { setThreads({ ...threads, [role]: t }); setScheme("Custom"); setPicker(null); }} onClose={() => setPicker(null)} /> : null}
                  </div>
                ))}
              </>
            ) : null}
            {tab === "border" ? (
              <>
                <label className="grid gap-1 text-sm font-medium">Border
                  <Select value={border} onChange={e => setBorder(e.target.value as TextBorder)}>{BORDERS.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}</Select>
                </label>
                <Range label="Space around text (squares)" value={padding} min={0} max={10} onChange={setPadding} disabled={border === "none"} />
                <div className="grid gap-1 text-sm font-medium">Effect
                  <Tabs id="text-effect" value={effect} onValueChange={setEffect} items={[{ value: "none", label: "None" }, { value: "outline", label: "Outline" }, { value: "shadow", label: "Shadow" }]} />
                </div>
                <Hint>Border and effect colours are on the Colors tab.</Hint>
              </>
            ) : null}
            {tab === "fabric" ? (
              <>
                <label className="grid gap-1 text-sm font-medium">Fabric
                  <Select value={fabricCount} onChange={e => setFabricCount(Number(e.target.value))}>{COUNTS.map(c => <option key={c} value={c}>Aida {c} count</option>)}</Select>
                </label>
                <label className="grid gap-1 text-sm font-medium">Fabric color (preview)
                  <Select value={fabric} onChange={e => setFabric(e.target.value)}>{FABRICS.map(f => <option key={f.hex} value={f.hex}>{f.label}</option>)}</Select>
                </label>
                <div className="grid gap-1 text-sm font-medium">Show finished size in
                  <Tabs id="text-units" value={units} onValueChange={setUnits} items={[{ value: "cm", label: "Centimeters" }, { value: "in", label: "Inches" }]} />
                </div>
                <Hint>Floss is DMC.</Hint>
              </>
            ) : null}
          </div>
        </ToolPanel>
        <ToolPanel>
          <Button disabled={!pattern} onClick={downloadPdf}><Download />Download PDF chart</Button>
          <Button variant="outline" disabled={!pattern} onClick={openInEditor}><Pencil />Open this pattern in Editor</Button>
        </ToolPanel>
      </ToolSidebar>
    </ToolLayout>
  );
}
