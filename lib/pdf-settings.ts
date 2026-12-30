import {measurementNumber,type MeasurementUnit} from "./measurement";
export type PdfSettings = {
  paperSize: "a4" | "letter";
  chartCellSize: 3 | 4 | 5;
  chartMode: "both" | "colour" | "bw";
  marginInches: number;
  stitchingOver: 1 | 2;
  shopName: string;
  // Shop link in the copyright footer; empty = the account's (Settings → Branding), else sorastitch.etsy.com.
  shopUrl?: string;
  flossOrder: "stitches" | "code";
  // How many pages the stitch chart is split into. 0 (or missing, in older projects) = automatic, from the chart
  // square size; otherwise exactly this many pages, with squares as large as that allows.
  chartPages?: number;
  // The hoop, Q-Snap or frame picked in the editor (inches, width × height): the PDF cover names it instead of the
  // nearest stock size, as long as the design still fits it.
  display?: PickedDisplay;
  // The unit picked in the editor. "cm": the cover names the hoop / frame in cm and the size table gains cm columns.
  units?: MeasurementUnit;
};
export type PickedDisplay = { kind: "frame" | "hoop" | "qsnap"; width: number; height: number };
export const CHART_PAGE_CHOICES = [1, 2, 4, 6, 9, 12, 16] as const;
export const DEFAULT_PDF_SETTINGS: PdfSettings = {
  paperSize:"a4", chartCellSize:4, chartMode:"both", marginInches:3,
  stitchingOver:1, shopName:"", flossOrder:"stitches", chartPages:0,
};
export function validatePdfSettings(value: unknown): PdfSettings {
  if(value===undefined)return {...DEFAULT_PDF_SETTINGS};
  if(!value||typeof value!=="object")throw new Error("Invalid PDF settings.");
  const p=value as PdfSettings;
  if(!["a4","letter"].includes(p.paperSize)||![3,4,5].includes(p.chartCellSize)||!["both","colour","bw"].includes(p.chartMode)||!Number.isFinite(p.marginInches)||p.marginInches<0||p.marginInches>6||![1,2].includes(p.stitchingOver)||typeof p.shopName!=="string"||p.shopName.length>80||(p.shopUrl!==undefined&&(typeof p.shopUrl!=="string"||p.shopUrl.length>120))||!["stitches","code"].includes(p.flossOrder)||(p.chartPages!==undefined&&p.chartPages!==0&&!(CHART_PAGE_CHOICES as readonly number[]).includes(p.chartPages))||(p.units!==undefined&&!["in","cm"].includes(p.units))||(p.display!==undefined&&(!["frame","hoop","qsnap"].includes(p.display.kind)||![p.display.width,p.display.height].every(v=>Number.isFinite(v)&&v>=2&&v<=60))))throw new Error("Invalid PDF settings. Check paper, chart size and fabric margin.");
  return {...p};
}
export type ChartTile = {sx:number;sy:number;cols:number;rows:number};
// Every page is laid out inside the area A4 and US Letter share (210 x 279.4 mm), centred on the real sheet, so the
// same PDF prints on either paper without anything cut off. dx/dy: where that area starts on the sheet.
export function printSafe(sheetWidth:number,sheetHeight:number){
  const width=sheetWidth>sheetHeight?279.4:210,height=sheetWidth>sheetHeight?210:279.4;
  return {width,height,dx:(sheetWidth-width)/2,dy:(sheetHeight-height)/2};
}
export const sheetSize=(settings:Pick<PdfSettings,"paperSize">)=>settings.paperSize==="letter"?{width:215.9,height:279.4}:{width:210,height:297};
export function planChart(width:number,height:number,settings:PdfSettings) {
  const sheet=sheetSize(settings),{width:pageWidth,height:pageHeight}=printSafe(sheet.width,sheet.height);
  const availableWidth=pageWidth-25,availableHeight=pageHeight-51;
  const maxCols=Math.floor(availableWidth/settings.chartCellSize);
  const maxRows=Math.floor(availableHeight/settings.chartCellSize);
  let columns=Math.max(1,Math.ceil(width/maxCols));
  let rows=Math.max(1,Math.ceil(height/maxRows));
  // A chosen page count: of every way to arrange that many pages in a grid, take the one with the largest squares.
  // Each page keeps at least 3 new stitches per side, so a small design never gets empty pages.
  const wanted=settings.chartPages??0;
  if(wanted>0){
    let best=-1;
    for(let c=1;c<=wanted;c++){
      if(wanted%c)continue;
      const r=wanted/c;
      if(c>1&&width/c<3||r>1&&height/r<3)continue;
      const tileCols=Math.ceil(width/c),tileRows=Math.ceil(height/r);
      const size=Math.min(availableWidth/tileCols,availableHeight/tileRows);
      if(size>best){best=size;columns=c;rows=r;}
    }
    if(best<0){columns=1;rows=1;}
  }
  // Sheets split the chart evenly and meet edge to edge: every stitch is on exactly one sheet.
  const edge=(index:number,count:number,length:number)=>Math.floor(index*length/count);
  const tiles:ChartTile[]=[];
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const sx=edge(col,columns,width),sy=edge(row,rows,height);
    tiles.push({sx,sy,cols:edge(col+1,columns,width)-sx,rows:edge(row+1,rows,height)-sy});
  }
  // Size of one chart square on the printed page (mm), as drawn: each sheet's squares grow to fill the page.
  const cellSize=Math.min(...tiles.map(t=>Math.min(availableWidth/t.cols,availableHeight/t.rows)));
  return {pageWidth,pageHeight,maxCols,maxRows,tiles,cellSize};
}
export function fabricDimensions(width:number,height:number,count:number,over:number,margin:number){
  const inchesWidth=width*over/count,inchesHeight=height*over/count;
  return {inchesWidth,inchesHeight,cmWidth:inchesWidth*2.54,cmHeight:inchesHeight*2.54,cutWidth:inchesWidth+margin*2,cutHeight:inchesHeight+margin*2};
}
// Smallest round hoop and picture frame (inches) for the finished piece, e.g. "Fits a 6-inch hoop or a 5×7 frame on 14 ct".
// Frame: width and height plus ½ inch in total. Hoop: a circle, so what counts is `span` (stitches across the circle that
// holds every stitch, see hoopSpan; the rectangle's diagonal by default) plus HOOP_PAD, as the ring hides the edge.
// The editor's hoop presets leave a full inch, so a design that is not quite round still fits its hoop.
const HOOPS=[3,4,5,6,7,8,9,10,12,14];
export const HOOP_PAD=.75;
const FRAMES:[number,number][]=[[4,6],[5,7],[8,8],[8,10],[11,14],[12,12],[12,16],[16,20],[18,24],[20,24]];
// "a" or "an" before a written size: an 8-inch, an 11.81×11.81, an 80 cm.
export const sizeArticle=(size:string)=>/^(8|1[18](?!\d))/.test(size)?"an":"a";
export function frameFit(width:number,height:number,count:number,over=1,span=Math.hypot(width,height),picked?:PickedDisplay,units:MeasurementUnit="in"){
  const {inchesWidth:w,inchesHeight:h}=fabricDimensions(width,height,count,over,0),pad=.5;
  // The picked hoop / frame, by the editor's own rule (hoop: the design's width and height 1 inch under it; frame: ½ inch;
  // Q-Snap: 1 inch), only while the design still fits it (a later resize falls back to the stock sizes).
  const room=picked?.kind==="frame"?.5:1,fits=picked&&w+room<=picked.width+.01&&h+room<=picked.height+.01;
  const hoop=fits&&picked.kind==="hoop"?picked.width:HOOPS.find(d=>span*over/count+HOOP_PAD<=d);
  // Written width × height, turned to match the design: a wide design says "7×5 frame".
  const found=FRAMES.find(([a,b])=>w+pad<=a&&h+pad<=b||w+pad<=b&&h+pad<=a),stock=found&&(w>h?[found[1],found[0]] as [number,number]:found);
  const frame=fits&&picked.kind!=="hoop"?[picked.width,picked.height] as [number,number]:stock;
  const on=over===1?`${count} ct`:`${count} ct over ${over}`;
  const num=(inches:number)=>measurementNumber(inches,units),cm=units==="cm",named=(size:string)=>`${sizeArticle(size)} ${size}`;
  const parts=[hoop&&`${named(num(hoop))}${cm?" cm":"-inch"} hoop`,frame&&`${named(`${num(frame[0])}×${num(frame[1])}`)}${cm?" cm":""} ${fits&&picked.kind==="qsnap"?"Q-Snap":"frame"}`].filter(Boolean);
  return {hoop,frame,text:parts.length?`Fits ${parts.join(" or ")} on ${on}`:`Larger than a ${num(20)}×${num(24)}${cm?" cm":""} frame on ${on}`};
}
