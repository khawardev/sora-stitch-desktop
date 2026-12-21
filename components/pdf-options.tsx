"use client";
import {Input} from "./ui/input";
import {Label} from "./ui/label";
import {NativeSelect as Select} from "./ui/native-select";
import {Hint} from "./ui/tool-layout";
import {CHART_PAGE_CHOICES,DEFAULT_PDF_SETTINGS,fabricDimensions,planChart,type PdfSettings} from "@/lib/pdf-settings";
import type {Pattern} from "@/lib/types";

// Label above its control.
const Field=({id,label,children}:{id:string;label:string;children:React.ReactNode})=><div className="grid gap-2"><Label htmlFor={id}>{label}</Label>{children}</div>;

export function PdfOptions({pattern,onChange}:{pattern:Pattern;onChange:(settings:PdfSettings)=>void}) {
  const settings=pattern.pdfSettings??DEFAULT_PDF_SETTINGS;
  const update=(patch:Partial<PdfSettings>)=>onChange({...settings,...patch});
  const plan=planChart(pattern.width,pattern.height,settings),pages=settings.chartPages??0;
  // What auto would give, so each fixed choice can say how it compares.
  const autoSheets=planChart(pattern.width,pattern.height,{...settings,chartPages:0}).tiles.length;
  const cut=fabricDimensions(pattern.width,pattern.height,pattern.fabricCount,settings.stitchingOver,settings.marginInches);
  return <details className="group border-t pt-3">
    <summary className="cursor-pointer font-medium">PDF & fabric settings</summary>
    <div className="flex flex-col gap-3 pt-4">
      <div className="grid grid-cols-2 gap-2.5">
        <Field id="pdf-paper" label="Paper size"><Select id="pdf-paper" value={settings.paperSize} onChange={e=>update({paperSize:e.target.value as PdfSettings["paperSize"]})}><option value="a4">A4</option><option value="letter">US Letter</option></Select></Field>
        <Field id="pdf-size" label="Chart squares"><Select id="pdf-size" value={settings.chartCellSize} disabled={pages>0} title={pages>0?"Set Chart pages to Auto to choose the square size":undefined} onChange={e=>update({chartCellSize:Number(e.target.value) as 3|4|5})}><option value="3">Small · 3+ mm</option><option value="4">Medium · 4+ mm</option><option value="5">Large · 5+ mm</option></Select></Field>
      </div>
      <Field id="pdf-pages" label="Chart pages">
        <Select id="pdf-pages" value={pages} onChange={e=>update({chartPages:Number(e.target.value)})}>
          <option value={0}>Auto · {autoSheets} {autoSheets===1?"page":"pages"} from square size</option>
          {CHART_PAGE_CHOICES.map(n=><option key={n} value={n}>{n} {n===1?"page":"pages"}</option>)}
        </Select>
      </Field>
      <Hint>{pages>0&&plan.tiles.length!==pages?`This design is too small to split into ${pages} pages, so its chart uses 1 page. `:""}Squares print at {plan.cellSize.toFixed(1)} mm.{plan.cellSize<2.5?" That is very small to stitch from; choose more pages for larger squares.":""} The complete one-page chart is always included at the end.</Hint>
      <div className="grid grid-cols-2 gap-2.5">
        <Field id="pdf-margin" label="Margin per side (in)"><Input id="pdf-margin" type="number" min="0" max="6" step="0.5" value={settings.marginInches} onChange={e=>{const value=Number(e.target.value);if(Number.isFinite(value)&&value>=0&&value<=6)update({marginInches:value});}}/></Field>
        <Field id="pdf-over" label="Stitching over"><Select id="pdf-over" value={settings.stitchingOver} onChange={e=>update({stitchingOver:Number(e.target.value) as 1|2})}><option value="1">1 · Aida</option><option value="2">2 · evenweave</option></Select></Field>
      </div>
      <Hint>Over 2 spans two fabric threads per cross. For 28-count evenweave over 2, select 28-count fabric.</Hint>
      <div className="grid gap-1 border-y py-2.5"><strong className="font-medium tabular-nums">Recommended fabric cut size: {cut.cutWidth.toFixed(2)} × {cut.cutHeight.toFixed(2)}″</strong><Hint>{(cut.cutWidth*2.54).toFixed(1)} × {(cut.cutHeight*2.54).toFixed(1)} cm · includes the full grid and 3″ margins on all four sides</Hint></div>
      <Field id="pdf-sort" label="Thread key order"><Select id="pdf-sort" value={settings.flossOrder} onChange={e=>update({flossOrder:e.target.value as PdfSettings["flossOrder"]})}><option value="stitches">Most stitches first</option><option value="code">DMC number</option></Select></Field>
      <Hint>{plan.tiles.length} chart {plan.tiles.length===1?"sheet":"sheets"} in each PDF. {plan.tiles.length>1?"Each sheet repeats 2 rows/columns of the sheet before (faded, behind a dashed line) to help you align them—stitch them only once. A complete page map is included at the end.":"Your design fits on one full-page chart."} Print at actual size.</Hint>
    </div>
  </details>;
}
