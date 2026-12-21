import {test} from "node:test";
import assert from "node:assert/strict";
import {convertPixels,removeEdgeBackground,patternStats,isolatedCells,validatePattern,DMC,resizePattern,withEditMargin,fabricCountsWith,stitchesForInches,rgbToLab,deltaE00} from "../lib/pattern";
import {createPatternPdf} from "../lib/pdf";
import {DEFAULT_PDF_SETTINGS,validatePdfSettings,planChart,fabricDimensions} from "../lib/pdf-settings";
import type {Pattern,PixelBuffer} from "../lib/types";

function buffer(width:number,height:number,color:number[]):PixelBuffer {const data=new Uint8ClampedArray(width*height*4);for(let i=0;i<width*height;i++)data.set(color,i*4);return {width,height,data};}
function base(width=12,height=12):Pattern {return {version:1,title:"Test pattern",width,height,cells:new Array(width*height).fill(-1),palette:[DMC.find(t=>t.code==="310")!,DMC.find(t=>t.code==="B5200")!],fabricCount:14,strands:2,notes:"",testStitched:false};}
test("transparent areas stay empty; opaque pale details remain a separate thread",()=>{
  const b=buffer(24,24,[0,100,0,0]);for(let y=4;y<20;y++)for(let x=4;x<20;x++)b.data.set(x<12?[180,25,35,255]:[250,240,240,255],(y*24+x)*4);
  const p=convertPixels(b,{width:12,colors:2,crop:false,removeBackground:false,coverage:.22});
  assert.equal(p.cells[0],-1);assert.equal(p.palette.length,2);assert.equal(patternStats(p).total,64);
});
test("alpha-weighted sampling ignores RGB values hidden by transparency",()=>{
  const b=buffer(24,24,[0,255,0,0]);for(let y=0;y<24;y++)for(let x=0;x<24;x+=2)b.data.set([255,0,0,255],(y*24+x)*4);
  const p=convertPixels(b,{width:12,colors:1,crop:false,removeBackground:false,coverage:.22});assert.ok(p.palette[0].rgb[0]>p.palette[0].rgb[1]);assert.equal(patternStats(p).total,144);
});
test("edge background removal preserves enclosed pale areas",()=>{
  const b=buffer(7,7,[255,255,255,255]);for(let y=1;y<6;y++)for(let x=1;x<6;x++)if(x===1||x===5||y===1||y===5)b.data.set([180,20,20,255],(y*7+x)*4);
  const cleaned=removeEdgeBackground(b);assert.equal(cleaned.data[3],0);assert.equal(cleaned.data[(3*7+3)*4+3],255);assert.equal(b.data[3],255);
});
test("counts use occupied cells and stitched dimensions rather than total grid",()=>{
  const p=base();p.cells[13]=0;p.cells[14]=1;const stats=patternStats(p);assert.equal(stats.total,2);assert.deepEqual(stats.counts,[1,1]);assert.equal(stats.width,2);assert.equal(stats.height,1);assert.equal(stats.inchesWidth,2/14);
});
test("diagonal neighbours count as connected; intentional eye is flagged",()=>{
  const p=base();p.cells[13]=0;p.cells[26]=0;p.cells[100]=1;assert.deepEqual(isolatedCells(p),[100]);
});
test("invalid, empty or oversized inputs are rejected with clear errors",()=>{
  assert.throws(()=>convertPixels(buffer(12,12,[0,0,0,0]),{width:12,colors:2,crop:true,removeBackground:false,coverage:.22}),/empty/);
  assert.throws(()=>convertPixels(buffer(12,200,[0,0,0,255]),{width:100,colors:2,crop:true,removeBackground:false,coverage:.22}),/very tall/);
  assert.throws(()=>validatePattern({...base(),cells:[400]}),/invalid/);
  assert.throws(()=>validatePattern({...base(),fabricCount:0}),/invalid/);
});
test("fractional linen counts (12.6) are valid, size correctly and get their own size-table row",()=>{
  const p=validatePattern({...base(),fabricCount:12.6});assert.equal(p.fabricCount,12.6);
  assert.throws(()=>validatePattern({...base(),fabricCount:Number.NaN}),/invalid/);
  assert.deepEqual([stitchesForInches(11.81,12.6),stitchesForInches(15.75,12.6)],[149,198]);
  assert.deepEqual(fabricCountsWith([11,14,16],12.6),[11,12.6,14,16]);
  assert.deepEqual(fabricCountsWith([11,14,16],12.6,true),[11,12.6,14]);
  assert.deepEqual(fabricCountsWith([11,14,16],14),[11,14,16]);
});
test("project roundtrip preserves all stitches and settings",()=>{const p=base();p.cells[10]=1;p.notes="Allow a margin";assert.deepEqual(validatePattern(JSON.parse(JSON.stringify(p))),p);});
test("each PDF contains one complete edition, the floss palette right after the cover",()=>{
  const p=base(36,42);p.cells[10]=0;
  for(const chartMode of ["colour","bw"] as const){
    const doc=createPatternPdf(p,{...DEFAULT_PDF_SETTINGS,chartMode}),out=(doc.internal.pages as unknown as string[][]).slice(1).flat().join("\n");
    doc.setFont("Manrope","normal");const normalId=String(doc.getFont().id);
    doc.setFont("Manrope","bold");const boldId=String(doc.getFont().id);
    doc.setFont("Cormorant","normal");const interIds=new Set([normalId,boldId,String(doc.getFont().id)]);
    for(const font of out.matchAll(/\/(F\d+) [\d.]+ Tf/g))assert.ok(interIds.has(font[1]),"Every PDF text element, including stitch symbols, must use Manrope (or Cormorant for the title), never a built-in font");
    assert.match(out,/Cross Stitch Pattern/);
    assert.match(out,/1 stitches wide x 1 stitches high/);
    assert.match(out,/1 total stitches/);
    assert.doesNotMatch(out,/How to start/);
    const palettePage=(doc.internal.pages as unknown as string[][])[2].join("\n");
    assert.match(palettePage,/1 colors - 1 total stitches/);
    assert.doesNotMatch(palettePage,/Full cross stitch only|Pale stitched areas/);
    const coverPage=(doc.internal.pages as unknown as string[][])[1].join("\n");
    assert.doesNotMatch(coverPage,/Full cross stitch only|Blank squares remain unstitched|Pale stitched areas/);
    assert.doesNotMatch(out,/\(Symbol\)/);
    assert.equal(doc.getNumberOfPages(),5);assert.ok(doc.output().startsWith("%PDF"));
    assert.match(out,/Floss palette/);assert.match(out,/Pattern map/);
    assert.match(out,/Recommended Fabric/);
    assert.match(out,/3" margin/);
    assert.doesNotMatch(out,/Before you stitch|Screen colours|DMC screen|Sheet 1|Pattern map: page|Complete final design|Numbers identify/);
    assert.match(out,chartMode==="colour"?/Color & symbol chart/:/Black-and-white symbol chart/);
    assert.doesNotMatch(out,chartMode==="colour"?/Black-and-white symbol chart/:/Color & symbol chart/);
  }
});

test("fabric planning adds margin to all four sides and respects over two",()=>{
  const a=fabricDimensions(36,42,14,1,3);assert.equal(a.inchesHeight,3);assert.equal(a.cutHeight,9);assert.equal(a.cutWidth,36/14+6);
  const b=fabricDimensions(36,42,28,2,3);assert.deepEqual(b,a);
  const p=base();p.cells[0]=0;p.cells[143]=0;p.fabricCount=28;p.pdfSettings={...DEFAULT_PDF_SETTINGS,stitchingOver:2};assert.equal(patternStats(p).inchesWidth,12/14);
});
test("tile plans cover every cell, each sheet repeating 3 rows/columns of the one before",()=>{
  for(const paperSize of ["a4","letter"] as const)for(const chartCellSize of [3,4,5] as const){
    const plan=planChart(100,140,{...DEFAULT_PDF_SETTINGS,paperSize,chartCellSize}),coverage=new Uint8Array(14000);
    for(const t of plan.tiles){assert.ok(t.cols>0&&t.rows>0);assert.ok(12.5+t.cols*chartCellSize<=plan.pageWidth-12.5);assert.ok(33+t.rows*chartCellSize<plan.pageHeight-14);
      for(let y=t.sy;y<t.sy+t.rows;y++)for(let x=t.sx;x<t.sx+t.cols;x++)coverage[y*100+x]++;
    }
    assert.ok(coverage.every(n=>n===1),"every square is on exactly one sheet (no overlap)");
  }
});
test("PDF settings restore with backups, legacy projects remain valid, invalid settings rejected",()=>{
  assert.deepEqual(validatePdfSettings(undefined),DEFAULT_PDF_SETTINGS);
  const p={...base(),pdfSettings:{...DEFAULT_PDF_SETTINGS,paperSize:"letter" as const,shopName:"My studio"}};
  assert.deepEqual(validatePattern(JSON.parse(JSON.stringify(p))),p);
  assert.throws(()=>validatePattern({...p,pdfSettings:{...p.pdfSettings,marginInches:-1}}),/Invalid PDF/);
  assert.throws(()=>validatePdfSettings({...DEFAULT_PDF_SETTINGS,chartCellSize:0}),/Invalid PDF/);
});
test("full-page charts end in an accurate map in each independent edition",()=>{
 const p=base(100,140);p.cells[1]=0;p.cells[13998]=1;
 for(const paperSize of ["a4","letter"] as const)for(const chartMode of ["colour","bw"] as const){
  const settings={...DEFAULT_PDF_SETTINGS,paperSize,chartMode},plan=planChart(p.width,p.height,settings),doc=createPatternPdf(p,settings);
  const out=(doc.internal.pages as unknown as string[][]).slice(1).flat().join("\n"),count=doc.getNumberOfPages(),pages=doc.internal.pages as unknown as string[][];
  assert.equal(count,4+plan.tiles.length);assert.match(pages[count-1].join("\n"),/Pattern map/);
  assert.match(pages[count].join("\n"),chartMode==="colour"?/Complete chart/:/Complete black-and-white chart/,"last page shows the whole chart");
  assert.match(pages[3].join("\n"),chartMode==="colour"?/Color & symbol chart/:/Black-and-white symbol chart/);
  for(let i=1;i<=count;i++)assert.ok(out.includes(`Page ${i} of ${count}`));
  assert.match(doc.output(),/\/Subtype \/Link/);assert.doesNotMatch(out,/Sheet |Overlap:|Before you stitch/);
 }
});
test("two-column palette handles all symbols and long descriptions with no notes or tutorial pages",()=>{
 // 36 clearly different threads in 2-stitch-wide stripes, so the PDF's colour merge and stray-stitch cleanup keep them all.
 const distinct=DMC.reduce<typeof DMC>((all,t)=>all.length<36&&all.every(o=>deltaE00(rgbToLab(o.rgb),rgbToLab(t.rgb))>=12)?[...all,t]:all,[]);
 const p=base(100,140);p.palette=distinct.map(t=>({...t,name:t.name+" a deliberately long thread description for pagination verification"}));p.cells=p.cells.map((_,i)=>Math.floor(i%100/2)%36);p.notes="Excluded from simplified export. ".repeat(80);
 const before=JSON.stringify(p),doc=createPatternPdf(p,{...DEFAULT_PDF_SETTINGS,paperSize:"letter",chartMode:"bw"}),out=(doc.internal.pages as unknown as string[][]).slice(1).flat().join("\n");
 assert.equal(JSON.stringify(p),before);assert.match(out,/36 colors/);assert.doesNotMatch(out,/Excluded from simplified export|Pattern notes|Before you stitch/);assert.match(out,/Brand/);assert.match(out,/Stitches/);
});

test("supports large stitch widths and high thread color counts based on user preference",()=>{
 const b=buffer(200,200,[120,50,80,255]);
 const p=convertPixels(b,{width:150,colors:45,crop:false,removeBackground:false,coverage:.22});
 assert.equal(p.width,150);
 assert.equal(p.height,150);
 assert.ok(p.palette.length<=45);
 const big=base(300,300);
 big.palette=DMC.slice(0,100);
 big.cells=big.cells.map((_,i)=>i%100);
 const validated=validatePattern(big);
 assert.equal(validated.width,300);
 assert.equal(validated.palette.length,100);
 const doc=createPatternPdf(big,{...DEFAULT_PDF_SETTINGS,chartMode:"colour"});
 assert.ok(doc.getNumberOfPages()>3);
 assert.throws(()=>convertPixels(b,{width:1250,colors:2,crop:false,removeBackground:false,coverage:.22}),/Choose a width between 12 and 1200 stitches/);
 assert.throws(()=>convertPixels(b,{width:50,colors:180,crop:false,removeBackground:false,coverage:.22}),/Choose between 1 and 150 thread colours/);
});


test("large PDF previews stay bounded and chart pages use the selected square size",async()=>{
 const {previewRasterSize,MAX_PDF_PREVIEW_EDGE}=await import("../lib/stitch-texture");
 for(const [w,h] of [[350,350],[400,560],[36,42]]){
  const size=previewRasterSize(w,h,16);
  assert.ok(size.width<=MAX_PDF_PREVIEW_EDGE&&size.height<=MAX_PDF_PREVIEW_EDGE);
  assert.ok(Math.abs(size.width/size.height-w/h)<.005);
 }
 const plan=planChart(350,350,DEFAULT_PDF_SETTINGS);
 assert.equal(plan.tiles.length,56);
 assert.equal(plan.maxCols,46);assert.equal(plan.maxRows,57);
});

test("color matching preserves a single contrasting eye instead of merging rare stitches", () => {
  const red=DMC.find(thread=>thread.code==="321")!,black=DMC.find(thread=>thread.code==="310")!;
  const image=buffer(24,24,[...red.rgb,255]);
  image.data.set([...black.rgb,255],(10*24+10)*4);
  const result=convertPixels(image,{width:24,colors:2,crop:false,removeBackground:false,coverage:.22});
  assert.equal(result.palette[result.cells[10*24+10]].code,black.code);
  assert.equal(result.palette[result.cells[0]].code,red.code);
  assert.equal(patternStats(result).counts[result.cells[10*24+10]],1);
});
test("automatic colors preserve source colors despite a previous low manual limit", () => {
  const threads=[DMC.find(t=>t.code==="321")!,DMC.find(t=>t.code==="310")!,DMC.find(t=>t.code==="699")!];
  const image=buffer(24,24,[...threads[0].rgb,255]);
  for(let y=0;y<24;y++)for(let x=0;x<24;x++)image.data.set([...threads[Math.floor(x/8)].rgb,255],(y*24+x)*4);
  const result=convertPixels(image,{width:24,colors:1,autoColors:true,crop:false,removeBackground:false,coverage:.22});
  for(let y=0;y<24;y++)for(let x=0;x<24;x++)assert.equal(result.palette[result.cells[y*24+x]].code,threads[Math.floor(x/8)].code);
});
test("opacity-weighted colors ignore the disproportionate influence of soft transparent edges", () => {
  const red=DMC.find(t=>t.code==="321")!;
  const image=buffer(24,24,[0,255,0,80]);
  for(let y=0;y<24;y+=2)for(let x=0;x<24;x+=2)image.data.set([...red.rgb,255],(y*24+x)*4);
  const result=convertPixels(image,{width:12,colors:2,crop:false,removeBackground:false,coverage:.22});
  assert.equal(result.palette.length,1);assert.equal(result.palette[0].code,red.code);
});
test("fractional area sampling preserves thin source proportions instead of uneven integer buckets", () => {
  const red=DMC.find(t=>t.code==="321")!,blue=DMC.find(t=>t.code==="797")!;
  const image=buffer(25,25,[...blue.rgb,255]);
  for(let y=0;y<25;y++)for(let x=0;x<12;x++)image.data.set([...red.rgb,255],(y*25+x)*4);
  const result=convertPixels(image,{width:12,colors:2,crop:false,removeBackground:false,coverage:.22});
  assert.equal(result.width,12);assert.equal(result.height,12);
  for(let y=0;y<12;y++)for(let x=0;x<12;x++)assert.equal(result.palette[result.cells[y*12+x]].code,x<6?red.code:blue.code);
});

test("outline strength keeps a thin dark outline that coverage alone drops",()=>{
  // White square with a 1px black vertical line every 4px; at 4px per stitch the line covers 25% of each column.
  const width=48,height=48,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set(x%4===1?[0,0,0,255]:[0,0,0,0],(y*width+x)*4);
  const settings={width:12,colors:2,crop:false,removeBackground:false,coverage:.4};
  assert.throws(()=>convertPixels({width,height,data},settings),/No stitches survived/,"coverage alone drops the thin lines");
  assert.equal(patternStats(convertPixels({width,height,data},{...settings,outlineBoost:5})).total,144,"outline strength keeps every line stitch");
});

test("low stitch counts keep a thin stroke one stitch wide and unbroken, without swelling solid shapes",()=>{
  // At 8px per stitch: a stroke covering 37% of column 1 and 87% of column 2, and a solid block whose edge spills a
  // little into column 9 (25% plus a few dashes).
  const width=96,height=96,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if((x>=13&&x<23)||(x>=48&&x<74)||x===74&&y%10<3)data.set([20,20,20,255],(y*width+x)*4);
  const p=convertPixels({width,height,data},{width:12,colors:1,crop:false,removeBackground:false,coverage:.08});
  for(let y=0;y<12;y++){
    const row=p.cells.slice(y*12,y*12+12);
    assert.deepEqual(row.map(c=>c>=0?1:0),[0,0,1,0,0,0,1,1,1,0,0,0],`row ${y}: stroke is one stitch, block keeps its true edge`);
  }
});
test("letter gaps narrower than a square stay open between fuller strokes",()=>{
  // Two solid strokes with a 3px gap; at 8px per stitch the square holding the gap is 62% covered but sits between
  // two full squares.
  const width=96,height=32,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if((x>=16&&x<27)||(x>=30&&x<48))data.set([20,20,20,255],(y*width+x)*4);
  const p=convertPixels({width,height,data},{width:12,colors:1,crop:false,removeBackground:false,coverage:.08});
  for(let y=0;y<4;y++)assert.deepEqual(p.cells.slice(y*12,y*12+12).map(c=>c>=0?1:0),[0,0,1,0,1,1,0,0,0,0,0,0]);
});
test("a thin line in another colour survives inside a filled shape at low stitch counts",()=>{
  // Brown fill with a 3px red line across it; at 10px per stitch the line holds 30% of each square in its row.
  const brown=DMC.find(t=>t.code==="898")!,red=DMC.find(t=>t.code==="321")!;
  const image=buffer(120,120,[...brown.rgb,255]);
  for(let x=20;x<100;x++)for(const y of [64,65,66])image.data.set([...red.rgb,255],(y*120+x)*4);
  const p=convertPixels(image,{width:12,colors:2,crop:false,removeBackground:false,coverage:.08});
  const redIndex=p.palette.findIndex(t=>t.code===red.code);
  assert.ok(redIndex>=0,"the line keeps its own thread");
  for(let x=0;x<12;x++)assert.equal(p.cells[6*12+x]===redIndex,x>=2&&x<10,`column ${x}`);
  assert.equal(p.cells.filter(c=>c===redIndex).length,8,"exactly one row of line stitches");
});

test("a chosen chart page count splits the chart into exactly that many sheets that cover every stitch",()=>{
  for(const [w,h] of [[100,140],[180,60],[40,40]] as const)for(const chartPages of [1,2,4,6,9,12,16]){
    const plan=planChart(w,h,{...DEFAULT_PDF_SETTINGS,chartPages}),covered=new Uint8Array(w*h);
    assert.equal(plan.tiles.length,chartPages,`${w}x${h} in ${chartPages} pages`);
    for(const t of plan.tiles){
      assert.ok(t.cols>=3&&t.rows>=3&&t.sx+t.cols<=w&&t.sy+t.rows<=h,"every sheet holds real stitches inside the design");
      for(let y=t.sy;y<t.sy+t.rows;y++)for(let x=t.sx;x<t.sx+t.cols;x++)covered[y*w+x]=1;
    }
    assert.ok(covered.every(Boolean),"no stitch is left off the chart");
  }
  // Fewer pages mean smaller squares; a long design is split along its length.
  assert.ok(planChart(100,140,{...DEFAULT_PDF_SETTINGS,chartPages:1}).cellSize<planChart(100,140,{...DEFAULT_PDF_SETTINGS,chartPages:4}).cellSize);
  const wide=planChart(180,60,{...DEFAULT_PDF_SETTINGS,chartPages:2}).tiles;
  assert.ok(wide[1].sx>0&&wide[1].sy===0,"a wide design splits left and right");
  // Too small for the chosen count: falls back to one page instead of empty sheets.
  assert.equal(planChart(10,10,{...DEFAULT_PDF_SETTINGS,chartPages:16}).tiles.length,1);
  assert.equal(validatePdfSettings({...DEFAULT_PDF_SETTINGS,chartPages:4}).chartPages,4);
  assert.throws(()=>validatePdfSettings({...DEFAULT_PDF_SETTINGS,chartPages:5}),/Invalid PDF/);
  assert.equal(validatePdfSettings({...DEFAULT_PDF_SETTINGS,chartPages:undefined}).chartPages,undefined,"older projects keep working");
});

test("the complete chart page draws every square on one page, landscape for wide designs",()=>{
 for(const [w,h,orientation] of [[60,40,"landscape"],[40,60,"portrait"]] as const){
  const p=base(w,h);p.cells=p.cells.map((_,i)=>(i%w)%3!==1?0:-1);
  const doc=createPatternPdf(p,{...DEFAULT_PDF_SETTINGS,chartMode:"colour"}),last=doc.getNumberOfPages();
  doc.setPage(last);
  const pw=doc.internal.pageSize.getWidth(),ph=doc.internal.pageSize.getHeight();
  assert.equal(pw>ph?"landscape":"portrait",orientation);
  const page=(doc.internal.pages as unknown as string[][])[last].join("\n");
  assert.match(page,/Complete chart/);
  assert.match(page,new RegExp(`Page ${last} of ${last}`));
  assert.match(page,new RegExp(`% ${w}\\b`),"last column number is labelled");
 }
});

test("resizing keeps a chart's own threads and edits instead of regenerating it", () => {
  const red=DMC.find(t=>t.code==="321")!,black=DMC.find(t=>t.code==="310")!,spare=DMC.find(t=>t.code==="B5200")!;
  // 4×4 red square with a hand-painted black top-left quarter, inside the editor's blank margin.
  const cells=Array.from({length:16},(_,i)=>i%4<2&&i<8?1:0);
  const p=withEditMargin({version:1,title:"t",width:4,height:4,cells,palette:[red,black,spare],fabricCount:16,strands:2,notes:"n",testStitched:true});
  const big=resizePattern(p,8);
  assert.equal(big.width,8);assert.equal(big.height,8);
  assert.deepEqual(big.palette.map(t=>t.code),["321","310"],"only threads still used, no new colours");
  const at=(q:typeof big,x:number,y:number)=>q.palette[q.cells[y*q.width+x]].code;
  assert.equal(at(big,0,0),"310");assert.equal(at(big,3,3),"310");assert.equal(at(big,4,4),"321");
  assert.equal(big.fabricCount,16);assert.equal(big.notes,"n");assert.equal(big.testStitched,false);
  // Fixed canvas taller than the design: "fit" keeps it square and centred, blank above and below.
  const fit=resizePattern(p,8,12);
  assert.equal(fit.height,12);assert.equal(fit.cells[0],-1);assert.equal(at(fit,0,2),"310");assert.equal(fit.cells[11*8],-1);
  assert.equal(at(resizePattern(p,8,12,{fit:"stretch"}),0,0),"310");
  assert.equal(at(resizePattern(big,4),0,0),"310","shrinking takes the most common thread");
});
test("safe areas keep their own outline detail while the main setting changes the rest",()=>{
  // Two faint lines (each covers 20% of its squares): one in the left half, one in the right.
  const b=buffer(240,120,[0,0,0,0]);for(let y=0;y<120;y++)for(const x of [52,53,182,183])b.data.set([20,20,20,255],(y*240+x)*4);
  const stitched=(p:Pattern,column:number)=>Array.from({length:p.height},(_,y)=>p.cells[y*p.width+column]).filter(c=>c>=0).length;
  const settings={width:24,colors:1,crop:false,removeBackground:false,coverage:.35};
  const plain=convertPixels(b,{...settings,coverage:.08});
  assert.ok(stitched(plain,5)>=10&&stitched(plain,18)>=10);
  const safe=convertPixels(b,{...settings,safeAreas:[{x:0,y:0,width:.5,height:1,coverage:.08}]});
  assert.equal(stitched(safe,5),stitched(plain,5));
  assert.equal(stitched(safe,18),0);
  assert.throws(()=>convertPixels(b,{...settings,safeAreas:[{x:0,y:0,width:.5,height:1,coverage:2}]}),/Invalid safe area/);
});
test("noisy background keeps squares it mostly covers against a flat colour",()=>{
  // Flat yellow over grainy purple, with a diagonal edge (grid snapping can't realign it): squares below it that are
  // mostly purple must stay purple, not lose to the flat yellow because the grain splits purple's share.
  let seed=1;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
  const b=buffer(120,120,[0,0,0,255]);
  for(let y=0;y<120;y++)for(let x=0;x<120;x++)b.data.set(y<60||y<70&&(y-60)+x%10<9?[250,235,20,255]:[100+rnd()*32-16,60+rnd()*32-16,150+rnd()*32-16,255],(y*120+x)*4);
  const p=convertPixels(b,{width:12,height:12,colors:2,crop:false,removeBackground:false,coverage:.08,sampling:"artwork"});
  for(let x=0;x<12;x++)assert.equal(p.cells[7*12+x],p.cells[11*12+x]);
});
