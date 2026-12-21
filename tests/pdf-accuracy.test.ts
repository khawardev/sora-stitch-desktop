// End-to-end PDF verification: every drawing call the real PDF generator makes is recorded, and each page is read
// back and checked against the pattern itself — header, size table, floss key, every chart square (colour and
// symbol) on every sheet and on the complete chart, sheets meeting edge to edge, center arrows, page map and page numbers.
import {test} from "node:test";
import assert from "node:assert/strict";
import {jsPDF} from "jspdf";
import {createPatternPdf,sizeRows,sizeRowLabel,STRANDS_NOTE} from "../lib/pdf";
import {DEFAULT_BRAND,copyrightLine} from "../lib/brand";
import {DEFAULT_PDF_SETTINGS,type PdfSettings} from "../lib/pdf-settings";
import {PDF_SYMBOLS,SINGLE_SYMBOL_COUNT,getPdfSymbol} from "../lib/pdf-symbols";
import {flossCodes as flossCodesOf,restoreDmcNames,convertPixels,patternStats,trimPattern,withEditMargin,DMC} from "../lib/pattern";
import type {Pattern,PixelBuffer} from "../lib/types";

type Call={page:number;op:string;args:unknown[];fill:number[]};
let log:Call[]=[];
(jsPDF as unknown as {API:{events:unknown[]}}).API.events.push(["initialized",function(this:Record<string,unknown>&{internal:{getCurrentPageInfo:()=>{pageNumber:number}}}){
  // Only top-level calls: jsPDF draws circles and triangles through its own lines().
  let fill=[0,0,0],depth=0;
  for(const op of ["setFillColor","rect","text","circle","triangle","lines","line"]){
    const original=this[op] as (...a:unknown[])=>unknown;
    this[op]=(...args:unknown[])=>{
      if(op==="setFillColor")fill=args.slice(0,3) as number[];
      else if(!depth)log.push({page:this.internal.getCurrentPageInfo().pageNumber,op,args,fill});
      depth++;
      try{return original.apply(this,args);}finally{depth--;}
    };
  }
}]);

const near=(a:number,b:number,tol=1e-6)=>Math.abs(a-b)<=tol;
const texts=(page:number)=>log.filter(c=>c.page===page&&c.op==="text").map(c=>String(c.args[0]));
const pages=()=>log.reduce((n,c)=>Math.max(n,c.page),0);
const pageWith=(heading:string)=>[...new Set(log.filter(c=>c.op==="text"&&c.args[0]===heading).map(c=>c.page))];
const grey=(rgb:number[])=>{const g=Math.round(Math.min(255,rgb[0]*.299+rgb[1]*.587+rgb[2]*.114));return [g,g,g];};

// A symbol call → the symbol it draws. Symbols are always text (Pattern Keeper reads them), never drawn shapes.
function symbolKey(calls:Call[],i:number):{key:string;x:number;y:number;skip:number}|null{
  const c=calls[i],a=c.args as number[];
  return c.op==="text"?{key:String(c.args[0]),x:a[1],y:a[2],skip:0}:null;
}

// Rebuilds one chart page from its drawing calls: the grid geometry from its lines, the sheet offset from its
// coordinate labels, then each square's fill colour and symbol.
function readChart(page:number){
  const calls=log.filter(c=>c.page===page);
  const lines=calls.filter(c=>c.op==="line").map(c=>c.args as number[]);
  const xs=[...new Set(lines.filter(l=>near(l[0],l[2])).map(l=>l[0]))].sort((a,b)=>a-b);
  const ys=[...new Set(lines.filter(l=>near(l[1],l[3])).map(l=>l[1]))].sort((a,b)=>a-b);
  const cols=xs.length-1,rows=ys.length-1,x0=xs[0],y0=ys[0],size=(xs[cols]-x0)/cols;
  assert.ok(near((ys[rows]-y0)/rows,size,1e-6),"square chart cells");
  xs.forEach((x,i)=>assert.ok(near(x,x0+i*size,1e-6),"evenly spaced grid"));
  const labels=calls.filter(c=>c.op==="text"&&/^\d+$/.test(String(c.args[0])));
  const top=labels.filter(c=>(c.args[2] as number)<y0).sort((a,b)=>(a.args[1] as number)-(b.args[1] as number));
  const side=labels.filter(c=>(c.args[1] as number)<x0).sort((a,b)=>(a.args[2] as number)-(b.args[2] as number));
  const sx=Number(top[0].args[0])-1,sy=Number(side[0].args[0])-1;
  assert.ok(near(top[0].args[1] as number,x0+size/2,1e-6)&&near(side[0].args[2] as number,y0+size/2+1,1e-6),"first labels sit on the first column and row");
  for(const l of top)assert.equal(Number(l.args[0])-1-sx,(Math.round(((l.args[1] as number)-x0)/size-.5)||0),"column label matches its column");
  for(const l of side)assert.equal(Number(l.args[0])-1-sy,(Math.round(((l.args[2] as number)-1-y0)/size-.5)||0),"row label matches its row");
  const fills=new Map<number,number[][]>(),symbols=new Map<number,string[]>();
  const cellOf=(x:number,y:number)=>{const col=Math.floor((x-x0)/size),row=Math.floor((y-y0)/size);return col>=0&&row>=0&&col<cols&&row<rows?row*cols+col:-1;};
  for(let i=0;i<calls.length;i++){
    const c=calls[i],a=c.args as number[];
    if(c.op==="rect"&&c.args[4]==="F"&&near(a[2],size)&&near(a[3],size)){const k=cellOf(a[0]+size/2,a[1]+size/2);if(k>=0)fills.set(k,[...(fills.get(k)??[]),c.fill]);continue;}
    if(c.op==="text"&&/^\d+$/.test(String(c.args[0]))&&cellOf(a[1],a[2])<0)continue;
    const s=symbolKey(calls,i);
    if(!s)continue;
    i+=s.skip;
    const k=cellOf(s.x,s.y);
    if(k>=0)symbols.set(k,[...(symbols.get(k)??[]),s.key]);
  }
  const arrows=calls.filter(c=>c.op==="triangle"&&(cellOf((c.args as number[])[0],(c.args as number[])[1])<0));
  return {sx,sy,cols,rows,x0,y0,size,fills,symbols,arrows};
}

function verifyPdf(raw:Pattern,settings:PdfSettings){
  log=[];
  const doc=createPatternPdf(raw,settings),total=doc.getNumberOfPages(),p=restoreDmcNames(raw);
  assert.equal(pages(),total);
  const stats=patternStats({...p,pdfSettings:settings}),colour=settings.chartMode!=="bw",over=settings.stitchingOver;
  const chartW=p.canvas?p.width:stats.width,chartH=p.canvas?p.height:stats.height;
  const stitched=p.cells.filter(c=>c>=0).length;

  // Cover: header and fabric table computed independently from the grid.
  const cover=texts(1);
  // The full layout is kept (blank rows included); sizes match the editor (two decimals).
  assert.ok(cover.includes(`${chartW} stitches wide x ${chartH} stitches high`),cover.join("|"));
  assert.ok(cover.includes(`${stitched.toLocaleString("en-US")} total stitches`));
  const coverStream=(doc.internal.pages as unknown as string[][])[1].join("\n");
  const inch=(v:number)=>`${+v.toFixed(2)}"`;
  const rows=sizeRows(p.fabricCount,over);
  assert.deepEqual(sizeRows(14,1).map(([c,o])=>sizeRowLabel(c,o)),["11 ct","14 ct","16 ct","18 ct","22 ct"],"Aida up to 22 ct only");
  for(const [count,rowOver] of rows){
    const label=sizeRowLabel(count,rowOver),i=cover.indexOf(label);
    assert.ok(i>=0,`row ${label}`);
    const w=chartW*rowOver/count,h=chartH*rowOver/count,m=settings.marginInches;
    assert.equal(cover[i+1],`${inch(w)} x ${inch(h)}`,`finished size on ${label}`);
    assert.equal(cover[i+2],`${inch(w+2*m)} x ${inch(h+2*m)}`,`fabric size on ${label}`);
    // Bold (the header's font) only on the row for the project's fabric count.
    const font=(t:string)=>new RegExp(`% ${t.replace(/[.*+?^${}()|[\]\\"]/g,"\\$&")}\nBT\n(/F\\d+)`).exec(coverStream)?.[1];
    if(rows.filter(([c,o])=>sizeRowLabel(c,o)===label).length===1)for(const t of [label])assert.equal(font(t)===font("Fabric Count"),count===p.fabricCount&&rowOver===over,`${t} bold only on the project's row`);
  }
  assert.ok(cover.some(t=>t.includes(`a ${settings.marginInches}" margin`)),"footnote states the margin");
  assert.equal(cover.some(t=>/^Fits (a|an) /.test(t)||t.startsWith("Larger than")),!!p.pdfSettings?.display,"fit line only for a picked hoop / frame");
  assert.ok(texts(2).includes("Floss palette"),"floss palette follows the cover");

  // Floss key: one row per used thread with its exact count, swatch colour and chart symbol.
  const used=new Map<string,number>();p.cells.forEach(c=>{if(c>=0)used.set(p.palette[c].code,(used.get(p.palette[c].code)??0)+1);});
  const keyPages=pageWith("Floss palette");
  assert.ok(keyPages.length>=1);
  const seen=new Map<string,number>();
  for(const page of keyPages){
    assert.ok(texts(page).includes(`${used.size} colors - ${stitched.toLocaleString("en-US")} total stitches`));
    const calls=log.filter(c=>c.page===page);
    for(let i=0;i<calls.length;i++){
      if(calls[i].op!=="text"||calls[i].args[0]!=="DMC")continue;
      const after=calls.slice(i+1).filter(c=>c.op==="text").slice(0,3).map(c=>String(c.args[0]));
      const [code,name,count]=after,index=p.palette.findIndex(t=>t.code===code);
      assert.ok(index>=0,`key lists DMC ${code}, which is in the chart`);
      assert.ok(!seen.has(code),`DMC ${code} listed once`);
      seen.set(code,Number(count.replace(/,/g,"")));
      assert.equal(name.replace(/\n/g," "),p.palette[index].name.replace(/\n/g," "));
      assert.equal(DMC.find(t=>t.code===code)?.name,p.palette[index].name,"name is the catalogue name for that code");
      // Swatch and symbol drawn just before the "DMC" text.
      let j=i-1;
      while(j>=0&&!(calls[j].op==="rect"&&near((calls[j].args as number[])[2],7)))j--;
      const keys:string[]=[];
      for(let k=j+1;k<i;k++){const s=symbolKey(calls,k);if(s){keys.push(s.key);k+=s.skip;}}
      assert.deepEqual(calls[j].fill,colour?p.palette[index].rgb:grey(p.palette[index].rgb),`swatch colour of DMC ${code}`);
      assert.deepEqual(keys,[getPdfSymbol(index)],`key symbol of DMC ${code}`);
    }
  }
  assert.deepEqual(new Map([...seen].sort()),new Map([...used].sort()),"key counts equal the chart's stitch counts, and list only used threads");
  assert.equal([...seen.values()].reduce((a,b)=>a+b,0),stitched);
  const symbolsInUse=[...used.keys()].map(code=>getPdfSymbol(p.palette.findIndex(t=>t.code===code)));
  assert.equal(new Set(symbolsInUse).size,symbolsInUse.length,"every thread has its own symbol");

  // Chart sheets and the complete chart: every square's colour and symbol.
  const sheetHeading=colour?"Color & symbol chart":"Black-and-white symbol chart";
  const sheets=pageWith(sheetHeading),complete=pageWith(colour?"Complete chart":"Complete black-and-white chart");
  assert.equal(complete.length,1);
  const covered=new Uint8Array(p.width*p.height);
  for(const page of [...sheets,...complete]){
    const chart=readChart(page),sheet=page!==complete[0];
    if(!sheet)assert.deepEqual([chart.sx,chart.sy,chart.cols,chart.rows],[0,0,p.width,p.height],"complete chart shows the whole grid");
    for(let row=0;row<chart.rows;row++)for(let col=0;col<chart.cols;col++){
      const k=row*chart.cols+col,gx=chart.sx+col,gy=chart.sy+row,c=p.cells[gy*p.width+gx];
      assert.ok(gx<p.width&&gy<p.height,"sheet stays inside the grid");
      covered[gy*p.width+gx]=1;
      const fills=chart.fills.get(k)??[],symbols=chart.symbols.get(k)??[];
      const expectedFills:number[][]=[];
      if(c>=0&&colour)expectedFills.push(p.palette[c].rgb);
      assert.deepEqual(fills,expectedFills,`page ${page} square (${gx+1},${gy+1}) fill`);
      assert.deepEqual(symbols,c>=0?[getPdfSymbol(c)]:[],`page ${page} square (${gx+1},${gy+1}) symbol`);
    }
    // Center arrows: all four on the complete chart; on a sheet, a pair for each center line it contains.
    const inX=p.width/2>=chart.sx&&p.width/2<=chart.sx+chart.cols,inY=p.height/2>=chart.sy&&p.height/2<=chart.sy+chart.rows;
    assert.equal(chart.arrows.length,(inX?2:0)+(inY?2:0),`page ${page} center arrows`);
  }
  assert.ok(covered.every(Boolean),"the sheets together show every square");
  // Sheets meet edge to edge, no repeated (overlap) rows or columns.
  const tiles=sheets.map(readChart);
  for(const t of tiles){
    if(t.sx>0)assert.ok(tiles.some(o=>o.sy===t.sy&&o.sx+o.cols===t.sx),"starts right after the sheet to the left");
    if(t.sy>0)assert.ok(tiles.some(o=>o.sx===t.sx&&o.sy+o.rows===t.sy),"starts right after the sheet above");
  }

  // Pattern map numbers are the chart sheets' page numbers; every page has a correct footer.
  const map=pageWith("Pattern map");
  assert.equal(map.length,1);
  const mapNumbers=texts(map[0]).filter(t=>/^\d+$/.test(t)).map(Number).sort((a,b)=>a-b);
  assert.deepEqual(mapNumbers,[...sheets].sort((a,b)=>a-b));
  for(let page=1;page<=total;page++){
    assert.ok(texts(page).includes(`Page ${page} of ${total}`),`footer on page ${page}`);
    assert.ok(texts(page).includes(`© ${settings.shopName||DEFAULT_BRAND.name} - ${copyrightLine(DEFAULT_BRAND.url)}`),`one footer line with shop link on page ${page}`);
  }
  // Strand count and a skein shopping list with every thread used.
  const keyText=keyPages.flatMap(texts).join(" ");
  assert.ok(keyText.includes(STRANDS_NOTE));
  const list=[...new Set(log.filter(c=>c.op==="text"&&String(c.args[0]).startsWith("Estimated DMC skeins to buy")).map(c=>c.page))];
  assert.ok(list.length>=1);
  // Skeins on the project's fabric, computed independently: 8 m six-strand skein = ~2,875 crosses per strand on 14 ct.
  const strandUse=new Map<string,number>();
  p.cells.forEach(c=>{if(c<0)return;const t=p.palette[c];for(const code of t.blend??[t.code])strandUse.set(code,(strandUse.get(code)??0)+(t.blend?1:p.strands));});
  const perStrand=2875*p.fabricCount/(14*over);
  const listTexts=list.flatMap(texts),shopping=listTexts.join(" "),skeins=new Map<string,number>();
  listTexts.forEach((t,i)=>{const m=/^DMC (\S+)$/.exec(t);if(!m)return;
    assert.ok(!skeins.has(m[1]),`DMC ${m[1]} listed once`);
    assert.equal(Number(listTexts[i+2]),Math.ceil(strandUse.get(m[1])!/perStrand),`skeins of ${m[1]}`);
    skeins.set(m[1],Number(listTexts[i+2]));});
  assert.deepEqual([...skeins.keys()].sort(),[...flossCodesOf(p)].sort(),"one row per DMC thread, blend threads included");
  // Same order as the floss key: each thread at its first appearance there (blend threads in printed order).
  const keyOrder:string[]=[];
  keyPages.flatMap(texts).forEach((t,i,all)=>{if(t==="DMC")for(const code of all[i+1].split("+\n"))if(!keyOrder.includes(code))keyOrder.push(code);});
  assert.deepEqual([...skeins.keys()],keyOrder,"shopping list follows the floss palette order");
  assert.match(shopping,new RegExp(`${skeins.size} DMC colors, ${[...skeins.values()].reduce((a,b)=>a+b,0)} skeins in total`));
  const crosses=Math.floor(Math.round(perStrand)/p.strands).toLocaleString("en-US");
  assert.match(shopping,new RegExp(`Estimate for ${p.fabricCount} ct${over===1?"":` \\(over ${over}\\)`} with ${p.strands} strands: one skein covers about ${crosses} full cross stitches`));
  if(over===1&&p.fabricCount===14&&p.strands===2)assert.equal(crosses,"1,437");
  assert.equal(complete[0],total,"complete chart is the last page");
}

function image(width:number,height:number,pixel:(x:number,y:number)=>number[]):PixelBuffer{
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set(pixel(x,y),(y*width+x)*4);
  return {width,height,data};
}
// A wide house-like subject on a transparent 5 x 7 in canvas, like the customer example.
const house=image(300,150,(x,y)=>x<15||x>=285||y<40&&Math.abs(x-150)>y*3.5?[0,0,0,0]:[Math.round(90+120*x/300),Math.round(150-60*y/150),Math.round(80+60*Math.sin(x/17)),255]);
const exported=(p:Pattern)=>trimPattern(withEditMargin(p));
const housePattern=exported({...convertPixels(house,{width:70,height:98,fit:"fit",colors:44,crop:false,removeBackground:false,coverage:.22,autoColors:false,sampling:"photo",dithering:"floyd-steinberg"},"House"),fabricCount:14});

test("PDF symbol set: typeable characters only, unique, no look-alikes",()=>{
  const symbols=Array.from({length:600},(_,i)=>getPdfSymbol(i));
  assert.equal(new Set(symbols).size,600);
  const typeable=/^[A-Z0-9#%@&$!+=?*\/<>~^]+$/;
  for(const s of symbols)assert.match(s,typeable,`${s} is typeable`);
  for(const s of symbols)assert.doesNotMatch(s,/[O0Il1S5]/,`${s} avoids look-alikes`);
  assert.equal(SINGLE_SYMBOL_COUNT,45);
  assert.ok(PDF_SYMBOLS.slice(0,SINGLE_SYMBOL_COUNT).every(s=>s.length===1),"the first 45 colours get one character each");
});

test("colour PDF of a 5 x 7 in / 14-count canvas matches the pattern on every page",()=>{
  assert.equal(housePattern.width,70);assert.equal(housePattern.height,98);
  assert.ok(patternStats(housePattern).width<70&&patternStats(housePattern).height<98,"stitched area is smaller than the chart in both directions");
  verifyPdf(housePattern,{...DEFAULT_PDF_SETTINGS,chartMode:"colour"});
});

test("black-and-white PDF matches the pattern on every page",()=>{
  verifyPdf(housePattern,{...DEFAULT_PDF_SETTINGS,chartMode:"bw"});
});

test("other PDF settings stay accurate: letter paper, over 2, 2.5 in margin, code order, fixed page count",()=>{
  for(const chartPages of [1,4,9])verifyPdf(housePattern,{...DEFAULT_PDF_SETTINGS,paperSize:"letter",stitchingOver:2,marginInches:2.5,flossOrder:"code",chartPages,chartMode:"colour"});
});

test("large chart with many colours: multi-page key, many sheets and every square correct",()=>{
  const p=exported(convertPixels(image(240,300,(x,y)=>[Math.round(255*x/240),Math.round(255*y/300),Math.round(128+100*Math.sin((x+y)/13)),255]),{width:160,colors:120,crop:false,removeBackground:false,coverage:.22,autoColors:false,sampling:"photo",dithering:"floyd-steinberg"},"Gradient"));
  assert.ok(patternStats(p).usedColors>20);
  verifyPdf(p,{...DEFAULT_PDF_SETTINGS,chartMode:"colour"});
});

test("pattern without a set canvas reports the stitched design size",()=>{
  const p=exported(convertPixels(image(80,60,(x,y)=>x>20&&x<60&&y>10&&y<50?[200,60,60,255]:[0,0,0,0]),{width:40,colors:4,crop:false,removeBackground:false,coverage:.22},"Box"));
  verifyPdf({...p,canvas:undefined},{...DEFAULT_PDF_SETTINGS,chartMode:"colour"});
});

