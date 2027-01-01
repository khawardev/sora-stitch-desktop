import {chartRgb, stitchTexture, renderPatternStitchCanvas} from "./stitch-texture";
import {jsPDF} from "jspdf";
import {DMC,restoreDmcNames,flossCodes,groupKeyEntries,hoopSpan,patternStats,safeFilename} from "./pattern";
import type {Pattern} from "./types";
import {drawPdfSymbol} from "./pdf-symbols";
import {backstitchCount,strokeBackstitch} from "./backstitch";
import {fabricDimensions,frameFit,planChart,printSafe,sheetSize,validatePdfSettings,type ChartTile,type PdfSettings} from "./pdf-settings";
import {measurementNumber} from "./measurement";
import {MANROPE_REGULAR, MANROPE_BOLD} from "./fonts-manrope";
import {CORMORANT_MEDIUM} from "./fonts-cormorant";
import {brand,brandLabel,copyrightLine,rgbOf,themeFor} from "./brand";
import {INTER_TIGHT_BOLD,INTER_TIGHT_MEDIUM} from "./fonts-fable";

const plain=(s:string)=>s.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/•/g,"-").replace(/[^\x20-\x7e\n©×–½]/g,"");

function formatTitle(raw:string):string {
  const clean=plain(raw).trim();
  if(!clean)return "Cross Stitch Pattern";
  return clean
    .split(/\s+/)
    .map(w=>w.charAt(0).toUpperCase()+w.slice(1).toLowerCase())
    .join(" ");
}

export type PdfVariant="colour"|"bw";

export const STRANDS_NOTE="Use 2 strands on 11–16 ct, 1–2 strands on 18 ct and higher.";
// Size table rows: [fabric count, stitched over], Aida 11–22 ct; a project on another count/over gets its own row.
const SIZE_ROWS:[number,number][]=[[11,1],[14,1],[16,1],[18,1],[22,1]];
export const sizeRowLabel=(count:number,over:number)=>count>=28||over>1?`${count} ct over ${over}`:`${count} ct`;
export function sizeRows(fabricCount:number,over:number):[number,number][]{
  if(SIZE_ROWS.some(([c,o])=>c===fabricCount&&o===over))return SIZE_ROWS.map(r=>[...r] as [number,number]);
  return [...SIZE_ROWS,[fabricCount,over] as [number,number]].sort((a,b)=>a[1]-b[1]||a[0]-b[0]);
}
// Where the chart grid sits on its page (mm, inside the print-safe area): shared with the Pattern Keeper check.
export function chartLayout(t:Pick<ChartTile,"cols"|"rows">,pageWidth:number,pageHeight:number){
  const size=Math.min((pageWidth-25)/t.cols,(pageHeight-51)/t.rows),w=t.cols*size,h=t.rows*size;
  return {size,w,h,x0:(pageWidth-w)/2,y0:33.5};
}

// Pages in a design's PDF without drawing its charts: cover and floss pages, one per chart section, the map, the full chart.
export const pdfPageCount=(p:Pattern)=>createPatternPdf(p,undefined,{summary:true}).getNumberOfPages()+planChart(p.width,p.height,validatePdfSettings(p.pdfSettings)).tiles.length+2;

// A listing can hold several designs: each one gets its full section (cover, floss palette, charts, map and complete
// chart) one after another in the same PDF. `summary` stops each section after its floss palette, for SEO analysis.
export function createPatternPdf(input:Pattern|Pattern[],override?:PdfSettings,{summary=false,title:listingTitle}:{summary?:boolean;title?:string}={}):jsPDF {
  // Near-duplicate colours merged, stray stitches cleaned and catalogue DMC names, on every PDF.
  const designs=(Array.isArray(input)?input:[input]).map(restoreDmcNames);
  if(!designs.length)throw new Error("Add at least one design to the listing.");
  const settings=validatePdfSettings(override??designs[0].pdfSettings),shop=brand(settings);
  const colour=settings.chartMode!=="bw";
  const {pageWidth:pw,pageHeight:ph}=planChart(1,1,settings);
  const doc=new jsPDF({unit:"mm",format:settings.paperSize,compress:true}),left=14,right=pw-14,bodyWidth=right-left;
  doc.setProperties({title:formatTitle(listingTitle??designs[0].title),subject:colour?"Color cross-stitch pattern":"Black-and-white cross-stitch pattern",creator:shop.name});
  // Each page is drawn in the print-safe area (fits A4 and US Letter): shift it to the centre of the real sheet.
  const offsets:{dx:number;dy:number}[]=[];
  function placeSafeArea(){
    const sheet=doc.internal.pageSize,{dx,dy}=printSafe(sheet.getWidth(),sheet.getHeight()),k=72/25.4;
    offsets[doc.getNumberOfPages()]={dx,dy};
    (doc.internal as unknown as {write:(data:string)=>void}).write(`1 0 0 1 ${(dx*k).toFixed(3)} ${(-dy*k).toFixed(3)} cm`);
  }
  function newPage(orientation:"portrait"|"landscape"="portrait"){doc.addPage(settings.paperSize,orientation);placeSafeArea();}
  placeSafeArea();

  // The shop's look (brand.ts). Fable & Row's Inter Tight fills the same two family slots, so every
  // text call below stays as it is: "Manrope" = the shop's sans, "Cormorant" = its serif.
  const look=themeFor(shop.name),fable=look.id==="fable";
  doc.addFileToVFS("Manrope-Regular.ttf", fable?INTER_TIGHT_MEDIUM:MANROPE_REGULAR);
  doc.addFont("Manrope-Regular.ttf", "Manrope", "normal");
  doc.addFileToVFS("Manrope-Bold.ttf", fable?INTER_TIGHT_BOLD:MANROPE_BOLD);
  doc.addFont("Manrope-Bold.ttf", "Manrope", "bold");
  // The wordmark's face, for design titles, so the title reads as part of the shop's wordmark.
  doc.addFileToVFS("Cormorant-Medium.ttf", fable?INTER_TIGHT_BOLD:CORMORANT_MEDIUM);
  doc.addFont("Cormorant-Medium.ttf", "Cormorant", "normal");
  const GOLD=rgbOf(look.gold),STRIPE=rgbOf(look.stripe),BAR_INK=rgbOf(fable?look.ink:look.barInk),SOFT=rgbOf(look.soft),wordmark=fable?look.wordmark??shop.name:brandLabel(shop.name);

  function text(s:string,x:number,y:number,size=10,align:"left"|"center"|"right"="left",bold=false,font="Manrope",rgb:[number,number,number]=rgbOf(look.ink)){
    (doc.internal as unknown as {write: (data: string) => void}).write(`% ${plain(s).replace(/[\r\n]+/g, " ")}`);
    doc.setFont(font,font==="Manrope"&&bold?"bold":"normal");
    doc.setFontSize(size);
    doc.setTextColor(...rgb);
    doc.text(plain(s),x,y,{align});
  }
  // The listing-infographic look: Cormorant titles, a light grey panel, white cards, black header bars, a gold row for
  // the project's own fabric. Chart pages stay white (printing, Pattern Keeper).
  const WHITE:[number,number,number]=[255,255,255];
  // Fable: a white page on the listing images' grid. Headings, notes and tables start at the left margin, the shop name
  // sits top right, tables have thin rules and one mustard row.
  function heading(s:string,y=16,size=15,x=pw/2){
    if(!fable)return text(s,x,y,size*1.5,"center",false,"Cormorant");
    text(s,left,y,size*1.5,"left",false,"Cormorant");text(wordmark,x*2-left,y,10,"right",true);
  }
  function note(s:string,y:number,size:number,x=pw/2,bold=false){if(fable)text(s,left,y,size,"left",bold,"Manrope",bold?undefined:SOFT);else text(s,x,y,size,"center",bold);}
  function rowBand(x:number,y:number,w:number,h:number,rgb:number[]){
    doc.setFillColor(...rgb as [number,number,number]);doc.rect(x,y,w,h,"F");
    if(fable){doc.setDrawColor(207,214,226);doc.setLineWidth(.2);doc.line(x,y+h,x+w,y+h);}
  }
  function panel(){
    if(fable)return;
    doc.setFillColor(...rgbOf(look.panel));doc.rect(6,6,pw-12,ph-12,"F");
  }
  function card(x:number,y:number,w:number,h:number){doc.setFillColor(...rgbOf(look.card));doc.rect(x,y,w,h,"F");}
  function bar(x:number,y:number,w:number,h:number){doc.setFillColor(...rgbOf(look.bar));if(fable)doc.rect(x,y+h-.6,w,.4,"F");else doc.rect(x,y,w,h,"F");}
  function ink(rgb:number[],factor=1){
    const c=colour?rgb:[rgb[0]*.299+rgb[1]*.587+rgb[2]*.114];
    return (c.length===1?[c[0],c[0],c[0]]:c).map(v=>Math.round(Math.min(255,v*factor))) as [number,number,number];
  }

  designs.forEach((p,index)=>addDesign(p,index));

  // Backstitch lines of `q` inside the squares sx…sx+cols × sy…sy+rows, drawn from page point ox, oy at `size` mm a square.
  // A stitch crossing a sheet edge is clipped to each sheet it touches (Liang–Barsky), so none is dropped.
  function backstitchLines(q:Pattern,sx:number,sy:number,cols:number,rows:number,ox:number,oy:number,size:number,rgb:[number,number,number]){
    const b=q.backstitch;if(!b?.paths.length)return;
    doc.setDrawColor(...rgb);doc.setLineWidth(Math.max(.2,size*.08*b.strands));doc.setLineCap("round");
    for(const pts of b.paths)for(let i=2;i<pts.length;i+=2){
      const ax=pts[i-2],ay=pts[i-1],dx=pts[i]-ax,dy=pts[i+1]-ay;let t0=0,t1=1;
      for(const [pp,qq] of [[-dx,ax-sx],[dx,sx+cols-ax],[-dy,ay-sy],[dy,sy+rows-ay]]){if(pp===0){if(qq<0)t1=-1;continue;}const r=qq/pp;if(pp<0)t0=Math.max(t0,r);else t1=Math.min(t1,r);}
      if(t1-t0>1e-9)doc.line(ox+(ax+t0*dx-sx)*size,oy+(ay+t0*dy-sy)*size,ox+(ax+t1*dx-sx)*size,oy+(ay+t1*dy-sy)*size);
    }
    doc.setLineCap("butt");
  }
  function addDesign(p:Pattern,index:number){
  if(index>0)newPage();
  const stats=patternStats({...p,pdfSettings:settings}),{tiles}=planChart(p.width,p.height,settings),title=formatTitle(p.title);
  function preview(x:number,y:number,w:number,h:number,faded=false){
    const cell=Math.min(w/p.width,h/p.height),ox=x+(w-p.width*cell)/2,oy=y+(h-p.height*cell)/2;
    if(typeof document!=="undefined"){
      const tileSize=Math.max(16,Math.min(64,Math.round(cell*12)));
      const paletteRgb=p.palette.map(t=>{
        let rgb=ink(t.rgb);
        if(faded)rgb=rgb.map(v=>Math.round(v*.38+255*.62)) as [number,number,number];
        return rgb;
      });
      // Stitches only, on plain white: no Aida hole texture behind the design.
      const canvas=renderPatternStitchCanvas(p,paletteRgb,tileSize,true),c2d=canvas.getContext("2d")!;
      c2d.globalCompositeOperation="destination-over";c2d.fillStyle="#ffffff";c2d.fillRect(0,0,canvas.width,canvas.height);
      c2d.globalCompositeOperation="source-over";strokeBackstitch(c2d,p.backstitch,canvas.width/p.width,0,0); // big charts render below tileSize
      // Opaque RGB JPEG avoids huge PNG predictor/alpha streams in PDF viewers.
      doc.addImage(canvas.toDataURL("image/jpeg",.94),"JPEG",ox,oy,p.width*cell,p.height*cell);
      canvas.width=1;canvas.height=1;
      return {ox,oy,cell};
    }
    doc.setLineCap("round");
    p.cells.forEach((c,i)=>{
      if(c<0)return;
      const xx=ox+(i%p.width)*cell,yy=oy+Math.floor(i/p.width)*cell;
      let rgb=ink(p.palette[c].rgb);
      if(faded)rgb=rgb.map(v=>Math.round(v*.38+255*.62)) as [number,number,number];
      stitchTexture(rgb,(ax,ay,bx,by,width,shade)=>{
        doc.setDrawColor(...shade);
        doc.setLineWidth(cell*width);
        doc.line(xx+ax*cell,yy+ay*cell,xx+bx*cell,yy+by*cell);
      },p.palette[c].half);
    });
    doc.setLineCap("butt");
    if(p.backstitch)backstitchLines(p,0,0,p.width,p.height,ox,oy,cell,ink(p.backstitch.thread.rgb) as [number,number,number]);
    return {ox,oy,cell};
  }

  // A small stitched wordmark with clear space around it, so the design below gets most of the page.
  // The brand above the card, on the panel, set like the infographics' shop name (tracked Cormorant capitals).
  panel();
  const track=2.2;
  let markSize=26;
  if(!fable){
  doc.setFont("Cormorant","normal");doc.setFontSize(markSize);doc.setTextColor(29,29,27);
  // jsPDF's centring ignores charSpace: centre by the tracked width. A long shop name shrinks to fit the page.
  const markWidth=()=>doc.getTextWidth(wordmark)+track*(wordmark.length-1);
  while(markWidth()>bodyWidth&&markSize>12)doc.setFontSize(--markSize);
  doc.text(wordmark,pw/2-markWidth()/2,22,{charSpace:track});
  }

  // Cormorant sets smaller than Manrope at the same point size, so the title starts larger.
  let titleSize=fable?34:24;
  doc.setFont("Cormorant","normal");
  doc.setFontSize(titleSize);
  let titleLines:string[]=doc.splitTextToSize(title,bodyWidth*(fable?.7:.8));
  while(titleLines.length>2&&titleSize>13){
    doc.setFontSize(--titleSize);
    titleLines=doc.splitTextToSize(title,bodyWidth*(fable?.7:.8));
  }
  const over=settings.stitchingOver,rowsForSize=sizeRows(p.fabricCount,over);
  const tableTop=ph-69-(rowsForSize.length-SIZE_ROWS.length)*7;
  const titleHeight=titleSize*0.3528*1.15;
  const titleY=tableTop-36-(titleLines.length-1)*titleHeight;
  const cardTop=30,imageTop=cardTop+6;
  // Logo and stitched preview on one white card, the title below it on the panel.
  if(!fable){
  card(left-2,cardTop,bodyWidth+4,titleY-titleSize*.27-6-cardTop);
  preview(left+4,imageTop,bodyWidth-8,titleY-imageTop-titleSize*.27-10);
  text(titleLines.join("\n"),pw/2,titleY,titleSize,"center",false,"Cormorant");
  }
  // A requested canvas (e.g. 10 x 14 in) is the full layout, blank fabric included: sizes are the finished piece.
  const chartWidth=p.canvas?p.width:stats.width,chartHeight=p.canvas?p.height:stats.height;
  const units=settings.units??p.pdfSettings?.units,fit=frameFit(chartWidth,chartHeight,p.fabricCount,over,hoopSpan(p),p.pdfSettings?.display,units).text;
  const kind=designs.length>1?`Design ${index+1} of ${designs.length} - Cross Stitch Pattern`:"Cross Stitch Pattern",size=`${chartWidth} stitches wide x ${chartHeight} stitches high`;
  // Fit line only when a hoop / frame was picked; a plain finished size (custom inches) gets none.
  const picked=!!p.pdfSettings?.display;
  const total=stats.total||!p.backstitch?.paths.length?`${stats.total.toLocaleString("en-US")} total stitches`:`${backstitchCount(p.backstitch).toLocaleString("en-US")} backstitches (backstitch only)`;
  if(fable){
    // Title top left, the design in the open space, then the facts in one row over the size table.
    const lines=titleLines.length,below=26+(lines-1)*titleHeight+7,facts=[size,total,`${stats.usedColors} DMC colors`],factsY=tableTop-(picked?12:7);
    text(titleLines.join("\n"),left,26,titleSize,"left",false,"Cormorant");text(wordmark,right,22,11,"right",true);
    text(kind,left,below,11,"left",false,"Manrope",SOFT);
    preview(left,below+7,bodyWidth,factsY-15-below-7);
    doc.setFillColor(...rgbOf(look.ink));doc.rect(left,factsY-7,bodyWidth,.4,"F");
    let x=left;doc.setFont("Manrope","bold");doc.setFontSize(9.5);
    const widthsOf=facts.map(f=>doc.getTextWidth(plain(f))),space=Math.min(16,(bodyWidth-widthsOf.reduce((a,b)=>a+b,0))/Math.max(1,facts.length-1));
    facts.forEach((f,i)=>{text(f,x,factsY-1,9.5,"left",true);x+=widthsOf[i]+space;});
    if(picked)text(fit,left,factsY+4.5,9.5);
  }else{
    text(kind,pw/2,tableTop-27,10.5,"center");
    text(size,pw/2,tableTop-20,9.5,"center");
    if(picked)text(fit,pw/2,tableTop-14.5,9.5,"center",true);
    text(total,pw/2,tableTop-(picked?8.5:14.5),9.5,"center");
  }

  // Same two-decimal sizes as the editor (25 x 16.64), trailing zeros dropped: 10.5" x 14".
  const inch=(v:number)=>`${+v.toFixed(2)}"`;
  const metric=units==="cm",cm=(v:number)=>measurementNumber(v,"cm");
  const tableWidth=bodyWidth*(fable||metric?1:.8),tableLeft=left+(bodyWidth-tableWidth)/2,widths=(metric?[.14,.18,.25,.18,.25]:[.28,.34,.38]).map(w=>tableWidth*w);
  let y=tableTop+6,xx=tableLeft;
  bar(tableLeft,tableTop+1,tableWidth,8.6);
  (metric?["Fabric Count","Finished Size","Recommended Fabric","Finished (cm)","Fabric (cm)"]:["Fabric Count","Finished Size","Recommended Fabric"]).forEach((v,i)=>{text(v,fable?xx+2:xx+widths[i]/2,y,9,fable?"left":"center",true,"Manrope",BAR_INK);xx+=widths[i];});
  y+=8;
  // The row for the project's own fabric count (and over) is bold. Each row states the "over" its sizes are computed with.
  for(const [row,[count,rowOver]] of rowsForSize.entries()){
    const own=count===p.fabricCount&&rowOver===over;
    rowBand(tableLeft,y-4.4,tableWidth,7,own?GOLD:row%2?STRIPE:WHITE);
    const finished=fabricDimensions(chartWidth,chartHeight,count,rowOver,0),cut=fabricDimensions(chartWidth,chartHeight,count,rowOver,settings.marginInches);
    xx=tableLeft;
    const dims=[[finished.inchesWidth,finished.inchesHeight],[cut.cutWidth,cut.cutHeight]];
    // Inch columns first, then the cm columns together.
    const sizes=[...dims.map(([w,h])=>`${inch(w)} x ${inch(h)}`),...(metric?dims.map(([w,h])=>`${cm(w)} x ${cm(h)} cm`):[])];
    [sizeRowLabel(count,rowOver),...sizes].forEach((v,i)=>{
      text(v,fable?xx+2:xx+widths[i]/2,y+(fable?.2:0),8.5,fable?"left":"center",count===p.fabricCount&&rowOver===over);
      xx+=widths[i];
    });
    y+=7;
  }
  const margin=Number.isInteger(settings.marginInches)?String(settings.marginInches):settings.marginInches.toFixed(2).replace(/0$/,"");
  note(`Recommended fabric includes a ${margin}"${metric?` (${cm(settings.marginInches)} cm)`:""} margin on all sides for framing.`,y+2,7);

  // Blends sharing a thread sit together (all the 841+… blends), then the single threads.
  const used=groupKeyEntries(p.palette.map((thread,index)=>({thread,index,count:stats.counts[index]})).filter(t=>t.count),
    (a,b)=>settings.flossOrder==="stitches"?b.count-a.count:a.thread.code.localeCompare(b.thread.code,undefined,{numeric:true})).map(t=>{
      // Print the group's thread first: "841+152 Beige Brown Light + Shell Pink Medium Light".
      if(!t.thread.blend||t.thread.blend[0]===t.lead)return t;
      const [a,b]=t.thread.blend,[na,nb]=t.thread.name.replace(/ \(blend, 1 strand each\)$/,"").split(" + ");
      return {...t,thread:{...t.thread,blend:[b,a] as [string,string],name:`${nb} + ${na} (blend, 1 strand each)`}};
    });
  // Backstitch thread gets its own key row (index -1: drawn as a line swatch), so a backstitch-only chart still has a key.
  const bs=p.backstitch?.paths.length?p.backstitch:undefined,bsCount=backstitchCount(bs);
  if(bs)used.push({thread:{...bs.thread,name:`${bs.thread.name} - backstitch, ${bs.strands} ${bs.strands===1?"strand":"strands"}`},index:-1,count:bsCount} as typeof used[number]);
  const strandWords=p.strands===1?"1 strand":`${p.strands} strands`;
  const columns=used.length>12?2:1,gap=7,cw=(bodyWidth-gap*(columns-1))/columns;
  const brandX=columns===2?16:25,idX=columns===2?29:45,descriptionX=columns===2?40:65;
  doc.setFont("Manrope","normal");
  doc.setFontSize(columns===2?8:10);
  const rows=used.map(t=>({...t,lines:doc.splitTextToSize(plain(t.thread.name),cw-descriptionX-15) as string[]})).map(t=>({...t,height:Math.max(9,t.lines.length*(columns===2?3.5:4.3)+3)}));
  let cursor=0,lastY=0;
  while(cursor<rows.length){
    lastY=0;
    newPage();
    panel();
    heading("Floss palette",15.5,14.5);
    const skeins=flossCodes(p).length;
    note((stats.total?`${stats.usedColors} colors${skeins!==stats.usedColors?` (${skeins} DMC threads)`:""} - ${stats.total.toLocaleString("en-US")} total stitches`:"Backstitch only")+(bs?` - ${bsCount.toLocaleString("en-US")} backstitches`:""),22.5,9.5);
    const howTo=(stats.total?`Each chart square is one full cross stitch; blank squares remain unstitched. ${STRANDS_NOTE}`:"No cross stitches: the whole design is backstitch. Each line on the chart is one stitch, from hole to hole.")+(p.palette.some(t=>t.blend)?" A+B entries are blends: one strand of each thread in the needle.":"")+(p.palette.some(t=>t.half)?" Squares with a diagonal line are half stitches (bottom left to top right).":"")+(p.backstitch?.paths.length?` Solid lines are backstitch: DMC ${p.backstitch.thread.code} ${p.backstitch.thread.name}, ${p.backstitch.strands} ${p.backstitch.strands===1?"strand":"strands"} (${backstitchCount(p.backstitch)} stitches)${stats.total?", worked after the cross stitches":""}.`+(p.backstitch.paths.some(q=>q.some(v=>v%1))?" Line ends between grid lines go through the centre of an Aida square: pierce the square with the needle tip.":""):"");
    doc.setFont("Manrope","normal");doc.setFontSize(8);
    note((doc.splitTextToSize(plain(howTo),bodyWidth) as string[]).join("\n"),27.5,8);
    const capacity=ph-75,chunk:typeof rows=[];
    let firstCount=0;
    for(let column=0;column<columns;column++){
      let height=0;
      while(cursor<rows.length&&height+rows[cursor].height<=capacity){chunk.push(rows[cursor]);height+=rows[cursor].height;cursor++;}
      if(column===0)firstCount=chunk.length;
    }
    if(!chunk.length)throw new Error("Thread description is too long to fit on the page.");
    let split=firstCount;
    if(columns===2){
      const sum=chunk.reduce((n,r)=>n+r.height,0);
      let h=0,candidate=0;
      while(candidate<chunk.length&&h<sum/2){h+=chunk[candidate].height;candidate++;}
      if(h<=capacity&&sum-h<=capacity)split=candidate;
    }
    for(let col=0;col<columns;col++){
      const group=columns===1?chunk:col===0?chunk.slice(0,split):chunk.slice(split),x=left+col*(cw+gap);
      let yy=40;
      const hs=["","Brand","ID","Description","Stitches"],pos=[x+4,x+brandX,x+idX,x+descriptionX,x+cw-1];
      bar(x,yy-5.6,cw,9.6);
      hs.forEach((v,i)=>text(v,pos[i],yy,columns===2?7:9,i===4?"right":"left",true,"Manrope",BAR_INK));
      yy+=9;
      for(const [ri,r] of group.entries()){
        if(yy+r.height>ph-17)throw new Error("Thread key pagination exceeded the page.");
        rowBand(x,yy-5,cw,r.height,ri%2?STRIPE:WHITE);
        const rgb=ink(chartRgb(r.thread));
        if(r.index<0){doc.setDrawColor(...rgb);doc.setLineWidth(.8);doc.line(x+2,yy+2,x+9,yy-2);}
        else{
          doc.setFillColor(...rgb);
          doc.rect(x+2,yy-3.5,7,7,"F");
          if(r.thread.half){doc.setDrawColor(90);doc.setLineWidth(.2);doc.line(x+2,yy+3.5,x+9,yy-3.5);}
          drawPdfSymbol(doc,r.index,x+5.5,yy,4,rgb[0]*.299+rgb[1]*.587+rgb[2]*.114<140);
        }
        text("DMC",x+brandX,yy+1,columns===2?7:9);
        // Blend codes ("3790+152") overflow the ID column on one line: one thread per line.
        text(r.thread.blend?`${r.thread.blend[0]}+\n${r.thread.blend[1]}`:r.thread.code,x+idX,yy+1,columns===2?7:9);
        text(r.lines.join("\n"),x+descriptionX,yy+1,columns===2?8:10);
        text(r.count.toLocaleString("en-US"),x+cw-1,yy+1,columns===2?8:10,"right");
        yy+=r.height;
      }
      lastY=Math.max(lastY,yy);
    }
  }

  // Shopping list: skeins per DMC thread on the project's fabric. One 8 m six-strand skein, 15% extra for starting and
  // finishing threads, covers ~2,875 full crosses per strand on 14 ct; usage scales with stitch size (count, over) and
  // strands, and a blend uses 1 strand of each of its threads.
  const strandStitches=new Map<string,number>();
  for(const t of used)for(const code of t.thread.blend??[t.thread.code])strandStitches.set(code,(strandStitches.get(code)??0)+t.count*(t.thread.blend?1:p.strands));
  const strandCrossesPerSkein=2875*p.fabricCount/(14*over),crossesPerSkein=Math.floor(Math.round(strandCrossesPerSkein)/p.strands);
  // Same order as the floss palette (threads listed in order of first appearance there), so the two lists read side by side.
  const skeinRows=[...strandStitches].map(([code,n])=>({code,thread:DMC.find(t=>t.code===code),skeins:Math.ceil(n/strandCrossesPerSkein)}));
  const totalSkeins=skeinRows.reduce((n,r)=>n+r.skeins,0);
  // Laid out like the floss palette: swatch, thread, description, skeins; two columns for long lists, continued on new pages.
  const sColumns=skeinRows.length>12?2:1,sWidth=(bodyWidth-gap*(sColumns-1))/sColumns,rowH=7,headH=24;
  let top=lastY+4,at=0;
  // Keep the list in one piece: if it does not fit under the palette, it starts on its own page.
  if(ph-17-top-headH<rowH*Math.ceil(skeinRows.length/sColumns)){newPage();panel();heading("Floss shopping list",17,14.5);top=24;}
  while(at<skeinRows.length){
    note(`Estimated DMC skeins to buy: ${skeinRows.length} DMC colors, ${totalSkeins} skeins in total`,top+5,9.5,undefined,true);
    note(`Estimate for ${over===1?`${p.fabricCount} ct`:`${p.fabricCount} ct (over ${over})`} with ${strandWords}: one skein covers about ${crossesPerSkein.toLocaleString("en-US")} full cross stitches. Buy an extra skein of the colors you use most.`,top+10.5,7.5);
    const perColumn=Math.max(1,Math.floor((ph-17-top-headH)/rowH)),chunk=skeinRows.slice(at,at+perColumn*sColumns),split=Math.ceil(chunk.length/sColumns);
    for(let col=0;col<sColumns;col++){
      const x=left+col*(sWidth+gap);
      let yy=top+19;
      bar(x,yy-4.4,sWidth,7.2);
      [["Thread",x+12,"left"],["Description",x+32,"left"],["Skeins",x+sWidth-2,"right"]].forEach(([v,px,al])=>text(v as string,px as number,yy,8,al as "left"|"right",true,"Manrope",BAR_INK));
      yy+=7;
      for(const [ri,r] of chunk.slice(col*split,(col+1)*split).entries()){
        rowBand(x,yy-4.4,sWidth,rowH,ri%2?STRIPE:WHITE);
        if(r.thread){doc.setFillColor(...ink(r.thread.rgb));doc.rect(x+3,yy-3,5,5,"F");}
        text(`DMC ${r.code}`,x+12,yy+.6,8);
        doc.setFont("Manrope","normal");doc.setFontSize(8);
        text((doc.splitTextToSize(plain(r.thread?.name??""),sWidth-32-16) as string[])[0]??"",x+32,yy+.6,8);
        text(String(r.skeins),x+sWidth-2,yy+.6,8.5,"right",true);
        yy+=rowH;
      }
    }
    at+=chunk.length;
    if(at<skeinRows.length){newPage();panel();heading("Floss shopping list",17,14.5);top=24;}
  }

  if(summary)return;
  const chartPages:number[]=[];
  for(const tile of tiles){
    newPage();
    heading(colour?"Color & symbol chart":"Black-and-white symbol chart",15.5,14.5);
    note("Blank squares remain unstitched.",21,7.5);
    drawChart(tile);
    chartPages.push(doc.getNumberOfPages());
  }

  newPage();
  heading("Pattern map",15.5,14.5);
  note("Click a box to jump to that page (PDF only).",21.5,8);
  const {ox,oy,cell}=preview(left,30,bodyWidth,ph-48,true);
  centerArrows(ox,oy,p.width*cell,p.height*cell,.5,.5);
  const {dx,dy}=offsets[doc.getNumberOfPages()];
  for(let i=0;i<tiles.length;i++){
    const t=tiles[i],x=ox+t.sx*cell,yy=oy+t.sy*cell,w=t.cols*cell,h=t.rows*cell;
    doc.setDrawColor(colour?190:75,colour?40:75,colour?40:75);
    doc.setLineWidth(.25);
    doc.rect(x,yy,w,h);
    const lw=Math.min(12,w*.8),lh=Math.min(8,h*.8);
    doc.setFillColor(255,255,255);
    doc.rect(x+(w-lw)/2,yy+(h-lh)/2,lw,lh,"F");
    text(String(chartPages[i]),x+w/2,yy+h/2+Math.min(1.5,lh*.22),Math.min(14,lw*2),"center",true);
    doc.link(x+dx,yy+dy,w,h,{pageNumber:chartPages[i]});
  }

  // Final page: the whole chart on one page, drawn as vector squares and symbols with the full grid, so it can be
  // zoomed in any PDF viewer to read every stitch. Wide designs get a landscape page so the chart is as large as possible.
  newPage(p.width>p.height?"landscape":"portrait");
  {
    const sheet=sheetSize(settings),{width:fw,height:fh}=p.width>p.height?printSafe(sheet.height,sheet.width):printSafe(sheet.width,sheet.height);
    heading(colour?"Complete chart":"Complete black-and-white chart",15.5,14.5,fw/2);
    note("The whole design on one page with every square. Zoom in to read individual stitches.",21,7.5,fw/2);
    drawChart({sx:0,sy:0,cols:p.width,rows:p.height},{pageWidth:fw,pageHeight:fh});
  }

  // Red triangles on the edges pointing at the design's center (fx, fy: the center as a share of the box shown).
  function centerArrows(x0:number,y0:number,w:number,h:number,fx:number|null,fy:number|null,topGap=0){
    const a=2.6;
    doc.setFillColor(...ink([200,40,40]));
    if(fx!==null){const cx=x0+fx*w;doc.triangle(cx,y0-topGap,cx-a/2,y0-topGap-a,cx+a/2,y0-topGap-a,"F");doc.triangle(cx,y0+h+.4,cx-a/2,y0+h+.4+a,cx+a/2,y0+h+.4+a,"F");}
    if(fy!==null){const cy=y0+fy*h;doc.triangle(x0-.4,cy,x0-.4-a,cy-a/2,x0-.4-a,cy+a/2,"F");doc.triangle(x0+w+.4,cy,x0+w+.4+a,cy-a/2,x0+w+.4+a,cy+a/2,"F");}
  }

  // `q`: the pattern to draw (the circular page draws the circle-cut copy). Returns where the chart landed.
  function drawChart(t:ChartTile,{pageWidth=pw,pageHeight=ph}:{pageWidth?:number;pageHeight?:number}={},q:Pattern=p){
    const {size,w,h,x0,y0}=chartLayout(t,pageWidth,pageHeight);
    // Thin lines stay thinner than the squares they separate, so tiny cells on the complete chart stay readable.
    const minor=Math.min(.08,size*.08),major=Math.min(.28,Math.max(.12,size*.18));
    const labelEvery=size*10>=4?10:size*50>=4?50:100;
    const cellAt=(x:number,yy:number)=>q.cells[(t.sy+yy)*q.width+t.sx+x];
    if(colour)for(let yy=0;yy<t.rows;yy++)for(let x=0;x<t.cols;x++){
      const c=cellAt(x,yy);
      if(c<0)continue;
      doc.setFillColor(...chartRgb(q.palette[c]) as [number,number,number]);
      doc.rect(x0+x*size,y0+yy*size,size,size,"F");
    }
    for(let yy=0;yy<t.rows;yy++)for(let x=0;x<t.cols;x++){
      const c=cellAt(x,yy);
      if(c<0)continue;
      const xx=x0+x*size,yp=y0+yy*size,rgb=chartRgb(q.palette[c]);
      const lum=rgb[0]*.299+rgb[1]*.587+rgb[2]*.114;
      drawPdfSymbol(doc,c,xx+size/2,yp+size/2,size,colour&&lum<140);
      // Half stitch: the diagonal it is worked along.
      if(q.palette[c].half){doc.setDrawColor(90);doc.setLineWidth(minor);doc.line(xx,yp+size,xx+size,yp);}
    }
    for(let x=0;x<=t.cols;x++){
      const heavy=(t.sx+x)%10===0;
      doc.setDrawColor(heavy?75:180);
      doc.setLineWidth(heavy?major:minor);
      doc.line(x0+x*size,y0,x0+x*size,y0+h);
      if(x<t.cols&&(x===0||(t.sx+x+1)%labelEvery===0))text(String(t.sx+x+1),x0+(x+.5)*size,y0-1.5,6.5,"center");
    }
    // Center row on this sheet: its row number moves left of the red arrow instead of under it.
    const cx=q.width/2-t.sx,cy=q.height/2-t.sy,arrowY=cy>=0&&cy<=t.rows?y0+cy*size:null;
    for(let yy=0;yy<=t.rows;yy++){
      const heavy=(t.sy+yy)%10===0;
      doc.setDrawColor(heavy?75:180);
      doc.setLineWidth(heavy?major:minor);
      doc.line(x0,y0+yy*size,x0+w,y0+yy*size);
      if(yy<t.rows&&(yy===0||(t.sy+yy+1)%labelEvery===0))text(String(t.sy+yy+1),x0-2-(arrowY!==null&&Math.abs(y0+(yy+.5)*size-arrowY)<2.5?1.4:0),y0+yy*size+size/2+1,6.5,"right");
    }
    if(q.backstitch)backstitchLines(q,t.sx,t.sy,t.cols,t.rows,x0,y0,size,colour?chartRgb(q.backstitch.thread) as [number,number,number]:[20,20,20]);
    // Center arrows wherever the design's center row/column falls on this sheet.
    centerArrows(x0,y0,w,h,cx>=0&&cx<=t.cols?cx/t.cols:null,cy>=0&&cy<=t.rows?cy/t.rows:null,4.2);
    return {x0,y0,w,h};
  }

  }

  const pages=doc.getNumberOfPages();
  for(let page=1;page<=pages;page++){
    doc.setPage(page);
    // Pages can differ in orientation (the complete chart may be landscape).
    const {width:pageW,height:pageH}=printSafe(doc.internal.pageSize.getWidth(),doc.internal.pageSize.getHeight());
    text(`© ${shop.name} - ${copyrightLine(shop.url)}`,left,pageH-9,7.5,"left");
    text(`Page ${page} of ${pages}`,pageW-14,pageH-9,7.5,"right");
  }
  return doc;
}

export function pdfFilename(p:{title:string},variant:PdfVariant="colour"){
  return safeFilename(p.title)+`-${variant==="bw"?"black-and-white":"color"}.pdf`;
}
