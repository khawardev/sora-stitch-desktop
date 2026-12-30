// Pre-publish check: builds the real PDFs (A4 and US Letter), reads them back with MuPDF and checks the publish rules.
// Server/Node only (MuPDF WASM).
import {createPatternPdf,chartLayout} from "./pdf";
import {brand,copyrightLine} from "./brand";
import {DMC,MAX_PATTERN_COLORS,MIN_COLOR_STITCHES,restoreDmcNames,hoopSpan,patternStats,validatePattern} from "./pattern";
import {frameFit,planChart,printSafe,validatePdfSettings,type PdfSettings} from "./pdf-settings";
import {getPdfSymbol,PDF_SYMBOLS} from "./pdf-symbols";
import {MAX_SIDE_STITCHES,type Pattern} from "./types";

export type Check={name:string;pass:boolean;detail:string};
export type PrepublishReport={pass:boolean;checks:Check[];warnings:string[];summary:string};
const MM=25.4/72,PRINT_MARGIN=5;
// Abbreviated or mistyped catalogue names (Md, V Dark, VyDk, "Darkark", Fuschia…).
export const BAD_DMC_NAME=/\b(?:Md|V|VD|U|Vy|VyDk|Dk|Lt|Blu|M)\b|(\w{3,})\1|Fuschia/;

type Mupdf=typeof import("mupdf");
type Page=ReturnType<ReturnType<Mupdf["Document"]["openDocument"]>["loadPage"]>;
const pageText=(page:Page)=>page.toStructuredText("").asText();
// Every character with its centre (mm, sheet coordinates).
function chars(page:Page){
  const out:{c:string;x:number;y:number;x1:number;y1:number;x2:number;y2:number}[]=[];
  page.toStructuredText("").walk({onChar(c,_o,_f,_s,q){
    const xs=[q[0],q[2],q[4],q[6]].map(v=>v*MM),ys=[q[1],q[3],q[5],q[7]].map(v=>v*MM);
    out.push({c,x:(xs[0]+xs[1]+xs[2]+xs[3])/4,y:(ys[0]+ys[1]+ys[2]+ys[3])/4,x1:Math.min(...xs),y1:Math.min(...ys),x2:Math.max(...xs),y2:Math.max(...ys)});
  }});
  return out;
}
// Drawn paths and images: bounds (mm) and the red centre-arrow triangles.
function drawing(mupdf:Mupdf,page:Page){
  const boxes:[number,number,number,number][]=[];let arrows=0;
  const add=(pts:number[][])=>{if(pts.length)boxes.push([Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[1])),Math.max(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[1]))]);};
  const points=(path:{walk:(w:object)=>void},m:number[])=>{const pts:number[][]=[];const at=(x:number,y:number)=>pts.push([(m[0]*x+m[2]*y+m[4])*MM,(m[1]*x+m[3]*y+m[5])*MM]);path.walk({moveTo:at,lineTo:at,curveTo:(_a:number,_b:number,_c:number,_d:number,x:number,y:number)=>at(x,y)});return pts;};
  const device=new mupdf.Device({
    fillPath(path,_e,ctm,_cs,color){const pts=points(path,ctm);add(pts);const corners=new Set(pts.map(q=>q.map(v=>v.toFixed(2)).join()));if(corners.size===3&&color.length===3&&color[0]>.6&&color[1]<.3&&color[2]<.3)arrows++;},
    strokePath(path,_s,ctm){add(points(path,ctm));},
    fillImage(_i,m){add([[0,0],[1,0],[0,1],[1,1]].map(([x,y])=>[(m[0]*x+m[2]*y+m[4])*MM,(m[1]*x+m[3]*y+m[5])*MM]));},
  });
  page.run(device,[1,0,0,1,0,0]);device.close();
  return {boxes,arrows};
}

export async function prepublishCheck(input:Pattern,override?:Partial<PdfSettings>):Promise<PrepublishReport>{
  const mupdf=await import("mupdf");
  const p=restoreDmcNames(validatePattern(input)),settings={...validatePdfSettings(p.pdfSettings),...override,chartMode:"colour" as const};
  const stats=patternStats({...p,pdfSettings:settings}),over=settings.stitchingOver;
  const chartW=p.canvas?p.width:stats.width,chartH=p.canvas?p.height:stats.height;
  const checks:Check[]=[],warnings:string[]=[];
  const docs=Object.fromEntries((["a4","letter"] as const).map(paperSize=>{
    const bytes=new Uint8Array(createPatternPdf(p,{...settings,paperSize}).output("arraybuffer"));
    return [paperSize,mupdf.Document.openDocument(bytes,"application/pdf")];
  }));

  // 1. Pattern Keeper: every stitched square on every chart page has its symbol as extractable text.
  const doc=docs.a4,pages=Array.from({length:doc.countPages()},(_,i)=>doc.loadPage(i)),texts=pages.map(pageText);
  const {tiles}=planChart(p.width,p.height,{...settings,paperSize:"a4"});
  const sheets=texts.flatMap((t,i)=>t.includes("Color & symbol chart")?[i]:[]),complete=texts.findIndex(t=>t.includes("Complete chart"));
  const allowed=new Set(PDF_SYMBOLS.join(""));
  let missing=0,wrong=0,extracted=0,expected=0;
  const readChart=(pageIndex:number,t:{sx:number;sy:number;cols:number;rows:number})=>{
    const sheet=pages[pageIndex].getBounds(),sw=(sheet[2]-sheet[0])*MM,sh=(sheet[3]-sheet[1])*MM,safe=printSafe(sw,sh);
    const {x0,y0,size}=chartLayout(t,safe.width,safe.height),found=new Map<number,string>();
    for(const ch of chars(pages[pageIndex])){
      const col=Math.floor((ch.x-safe.dx-x0)/size),row=Math.floor((ch.y-safe.dy-y0)/size);
      if(!ch.c.trim()||col<0||row<0||col>=t.cols||row>=t.rows)continue;
      extracted++;
      if(!allowed.has(ch.c))wrong++;
      found.set(row*t.cols+col,(found.get(row*t.cols+col)??"")+ch.c);
    }
    for(let row=0;row<t.rows;row++)for(let col=0;col<t.cols;col++){
      const c=p.cells[(t.sy+row)*p.width+t.sx+col],got=found.get(row*t.cols+col);
      if(c<0){if(got)wrong++;continue;}
      expected+=getPdfSymbol(c).length;
      if(!got)missing++;else if(got!==getPdfSymbol(c))wrong++;
    }
  };
  sheets.forEach((pageIndex,i)=>tiles[i]&&readChart(pageIndex,tiles[i]));
  if(complete>=0)readChart(complete,{sx:0,sy:0,cols:p.width,rows:p.height});
  const keeper=sheets.length===tiles.length&&complete>=0&&!missing&&!wrong&&extracted===expected;
  checks.push({name:"Pattern Keeper text extraction",pass:keeper,detail:`${sheets.length} chart page(s) + complete chart: ${extracted} symbols extracted / ${expected} expected, ${missing} stitched squares without a symbol, ${wrong} wrong or extra`});

  // 2. Colors.
  checks.push({name:"Color count within limit",pass:stats.usedColors<=MAX_PATTERN_COLORS,detail:`${stats.usedColors} colors (limit ${MAX_PATTERN_COLORS})`});
  const rare=p.palette.flatMap((t,i)=>stats.counts[i]&&stats.counts[i]<MIN_COLOR_STITCHES?[`${t.code} (${stats.counts[i]})`]:[]);
  checks.push({name:`No color under ${MIN_COLOR_STITCHES} stitches`,pass:!rare.length,detail:rare.length?`under ${MIN_COLOR_STITCHES}: ${rare.join(", ")}`:"all colors have enough stitches"});

  // 3. Centre arrows.
  const map=texts.findIndex(t=>t.includes("Pattern map"));
  const arrowsOn=(i:number)=>i>=0?drawing(mupdf,pages[i]).arrows:0;
  const sheetArrows=tiles.every((t,i)=>{const inX=p.width/2>=t.sx&&p.width/2<=t.sx+t.cols,inY=p.height/2>=t.sy&&p.height/2<=t.sy+t.rows;return arrowsOn(sheets[i])>=(inX?2:0)+(inY?2:0);});
  const arrowsOk=arrowsOn(complete)>=4&&arrowsOn(map)>=4&&sheetArrows;
  checks.push({name:"Center arrows present",pass:arrowsOk,detail:`complete chart ${arrowsOn(complete)}, pattern map ${arrowsOn(map)}, chart pages with the center ${sheetArrows?"ok":"missing"}`});

  // 4. DMC names.
  const badNames=p.palette.flatMap(t=>{
    const codes=t.blend??[t.code];
    if(codes.some(code=>!DMC.some(d=>d.code===code)))return [`${t.code}: not a DMC code`];
    const dmc=DMC.find(d=>d.code===t.code);
    if(!t.blend&&dmc&&t.name.replace(/ \(half stitch\)$/,"")!==dmc.name)return [`${t.code}: "${t.name}" should be "${dmc.name}"`];
    return codes.flatMap(code=>{const n=DMC.find(d=>d.code===code)!.name;return BAD_DMC_NAME.test(n)?[`${code}: "${n}"`]:[];});
  });
  checks.push({name:"DMC names valid",pass:!badNames.length,detail:badNames.length?badNames.join("; "):`${p.palette.length} threads match the DMC catalogue`});

  // 5. Both page sizes: everything drawn sits inside the area A4 and Letter share, with a printer margin.
  const fitIssues:string[]=[];
  for(const [paper,d] of Object.entries(docs))for(let i=0;i<d.countPages();i++){
    const page=d.loadPage(i),b=page.getBounds(),sw=(b[2]-b[0])*MM,sh=(b[3]-b[1])*MM,safe=printSafe(sw,sh);
    const lo=[safe.dx+PRINT_MARGIN,safe.dy+PRINT_MARGIN],hi=[safe.dx+safe.width-PRINT_MARGIN,safe.dy+safe.height-PRINT_MARGIN];
    const boxes=[...drawing(mupdf,page).boxes,...chars(page).filter(c=>c.c.trim()).map(c=>[c.x1,c.y1,c.x2,c.y2] as [number,number,number,number])];
    const out=boxes.filter(([x1,y1,x2,y2])=>x1<lo[0]-.01||y1<lo[1]-.01||x2>hi[0]+.01||y2>hi[1]+.01);
    if(out.length)fitIssues.push(`${paper} page ${i+1}: ${out.length} item(s) outside`);
  }
  checks.push({name:"Fits A4 and US Letter",pass:!fitIssues.length,detail:fitIssues.length?fitIssues.slice(0,6).join("; "):`all pages inside 210 x 279.4 mm minus ${PRINT_MARGIN} mm margins`});
  const footer=copyrightLine(brand(settings).url);
  checks.push({name:"Copyright footer on every page",pass:texts.every(t=>t.replace(/\s+/g," ").includes(footer)),detail:footer});

  if(Math.max(chartW,chartH)>MAX_SIDE_STITCHES)warnings.push(`Design is ${chartW} x ${chartH} stitches: over ${MAX_SIDE_STITCHES} on a side.`);
  const fit=frameFit(chartW,chartH,p.fabricCount,over,hoopSpan(p),p.pdfSettings?.display,p.pdfSettings?.units).text;
  const inches=(n:number)=>+(n*over/p.fabricCount).toFixed(1);
  const summary=[
    `Stitch size: ${chartW} x ${chartH} stitches (${inches(chartW)} x ${inches(chartH)} in on ${p.fabricCount} ct${over>1?` over ${over}`:""})`,
    `Total stitches: ${stats.total.toLocaleString("en-US")}`,
    `Colors: ${stats.usedColors} DMC`,
    `Frame fit: ${fit}`,
    `Pattern Keeper compatible: ${keeper?"yes":"no"}`,
  ].join("\n");
  return {pass:checks.every(c=>c.pass),checks,warnings,summary};
}

export function formatReport(r:PrepublishReport){
  return [...r.checks.map(c=>`${c.pass?"PASS":"FAIL"}  ${c.name} — ${c.detail}`),...r.warnings.map(w=>`WARN  ${w}`),"","Listing summary:",r.summary].join("\n");
}
