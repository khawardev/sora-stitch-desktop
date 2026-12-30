// Publish rules: Pattern Keeper text symbols, center arrows, A4/Letter fit,
// DMC names, text fixes, frame fit, presets and the pre-publish report.
import {test} from "node:test";
import assert from "node:assert/strict";
import {jsPDF} from "jspdf";
import {createPatternPdf,STRANDS_NOTE} from "../lib/pdf";
import {DEFAULT_BRAND,copyrightLine,setBrandSource} from "../lib/brand";
import {DEFAULT_PDF_SETTINGS,frameFit,validatePdfSettings} from "../lib/pdf-settings";
import {DMC,mergeRareColors,restoreDmcNames,hoopCrop,hoopSpan,patternStats} from "../lib/pattern";
import {BAD_DMC_NAME,prepublishCheck} from "../lib/prepublish";
import {FRAME_PRESETS,displayDesignInches,oversizeWarning,type Pattern} from "../lib/types";

// Test switch: drop chart symbols "#" from the PDF text, as a drawn-shape symbol would be lost to text extraction.
let dropSymbol=false;
(jsPDF as unknown as {API:{events:unknown[]}}).API.events.push(["initialized",function(this:Record<string,unknown>){
  const original=this.text as (...a:unknown[])=>unknown;
  this.text=(...args:unknown[])=>dropSymbol&&args[0]==="#"?this:original.apply(this,args);
}]);

const thread=(code:string)=>DMC.find(t=>t.code===code)!;
// A design of 6 well-separated colours in 4x4 blocks, big enough to need several chart pages.
function blocks(width:number,height:number,codes=["310","B5200","321","700","797","444"]):Pattern{
  const cells=Array.from({length:width*height},(_,i)=>{const x=i%width,y=Math.floor(i/width);return (Math.floor(x/4)+Math.floor(y/4))%codes.length;});
  return {version:1,title:"Rule test",width,height,cells,palette:codes.map(thread),fabricCount:14,strands:2,notes:"",testStitched:false};
}
async function pdfText(p:Pattern){
  const mupdf=await import("mupdf");
  const doc=mupdf.Document.openDocument(new Uint8Array(createPatternPdf(p,{...DEFAULT_PDF_SETTINGS,chartMode:"colour"}).output("arraybuffer")),"application/pdf");
  return Array.from({length:doc.countPages()},(_,i)=>doc.loadPage(i).toStructuredText("").asText().replace(/\s+/g," "));
}

test("Pattern Keeper: every stitched square on every chart page extracts as its text symbol",async()=>{
  const r=await prepublishCheck(blocks(130,90));
  const keeper=r.checks.find(c=>c.name==="Pattern Keeper text extraction")!;
  assert.ok(keeper.pass,keeper.detail);
  assert.match(keeper.detail,/0 stitched squares without a symbol, 0 wrong or extra/);
  assert.match(r.summary,/Pattern Keeper compatible: yes/);
});

test("Pattern Keeper check fails when a symbol is missing from the PDF text",async()=>{
  dropSymbol=true;
  try{
    const r=await prepublishCheck(blocks(40,40));
    const keeper=r.checks.find(c=>c.name==="Pattern Keeper text extraction")!;
    assert.equal(keeper.pass,false);
    assert.doesNotMatch(keeper.detail,/ 0 stitched squares without a symbol/);
    assert.match(r.summary,/Pattern Keeper compatible: no/);
  }finally{dropSymbol=false;}
});

test("conversion colours are left alone: no merging, no stray-stitch cleanup",()=>{
  const p=blocks(20,20,["B5200","White","310"]);p.cells[10*20+10]=2;
  const out=restoreDmcNames(p);
  assert.deepEqual(out.cells,p.cells);
  assert.deepEqual(out.palette.map(t=>t.code),["B5200","White","310"]);
  assert.equal(patternStats(out).total,400);
});

test("merge rare colours (opt-in): threads under the limit take the closest kept thread, nothing is unstitched",()=>{
  const p=blocks(20,20,["310","B5200","321"]);
  p.cells=p.cells.map(()=>1);for(let i=0;i<5;i++)p.cells[i]=0;p.cells[50]=2;p.cells[51]=-1;
  const {cells,merged}=mergeRareColors(p,30);
  assert.deepEqual(merged.map(m=>m.from).sort(),["310","321"]);
  assert.ok(cells.every((c,i)=>p.cells[i]<0?c===-1:c===1),"rare stitches recoloured, blank stays blank");
  assert.equal(mergeRareColors(p,3).merged.map(m=>m.from).join(),"321","only threads under the limit");
});

test("PDF: center arrows, both paper sizes, DMC names and copyright pass the pre-publish check",async()=>{
  const r=await prepublishCheck(blocks(130,90));
  for(const c of r.checks)assert.ok(c.pass,`${c.name}: ${c.detail}`);
  assert.ok(!r.checks.some(c=>/overlap/i.test(c.name)));
  assert.deepEqual(r.warnings,["Design is 130 x 90 stitches: over 120 on a side."]);
});

test("pre-publish summary is ready for the listing description",async()=>{
  const r=await prepublishCheck(blocks(60,90));
  assert.deepEqual(r.summary.split("\n").map(l=>l.split(":")[0]),["Stitch size","Total stitches","Colors","Frame fit","Pattern Keeper compatible"]);
  assert.match(r.summary,/Stitch size: 60 x 90 stitches \(4.3 x 6.4 in on 14 ct\)/);
  assert.match(r.summary,/Frame fit: Fits a 9-inch hoop or a 5×7 frame on 14 ct/);
  assert.match(r.summary,/Colors: 6 DMC/);
  assert.deepEqual(r.warnings,[]);
});

test("DMC catalogue names are spelled out and the 3818 typo is fixed",()=>{
  assert.equal(thread("3818").name,"Emerald Green Ultra Very Dark");
  assert.equal(thread("33").name,"Fuchsia");
  for(const t of DMC)assert.doesNotMatch(t.name,BAD_DMC_NAME,`${t.code} ${t.name}`);
  // Saved patterns with an old misspelt name get the catalogue name back in the PDF.
  const old=blocks(8,8,["3818"]);old.palette[0]={...old.palette[0],name:"Emerald Green Ultra Very Darkark"};
  assert.equal(restoreDmcNames(old).palette[0].name,"Emerald Green Ultra Very Dark");
});

test("PDF text: strands note, US spelling, map hint, size rows, no how-to-start page, frame fit and copyright",async()=>{
  const pages=await pdfText(blocks(130,90)),all=pages.join(" ");
  assert.ok(all.includes(STRANDS_NOTE));
  assert.doesNotMatch(all,/colour|centre|strands of floss for single threads|Darkark/i);
  assert.ok(all.includes("Color & symbol chart"));
  assert.ok(all.includes("Click a box to jump to that page (PDF only)."));
  assert.doesNotMatch(pages[0],/28 ct|32 ct|over 2/,"size table stops at 22 ct");
  assert.doesNotMatch(pages[0],/Fits a/,"a plain finished size has no fit line");
  const framed=blocks(130,90);framed.pdfSettings={...validatePdfSettings(framed.pdfSettings),display:{kind:"frame",width:10,height:8}};
  assert.match((await pdfText(framed))[0],/Fits a 14-inch hoop or a 10×8 frame on 14 ct/);
  assert.ok(!all.includes("How to start"),"no how-to-start page");
  pages.forEach((t,i)=>assert.ok(t.includes(copyrightLine(DEFAULT_BRAND.url)),`copyright on page ${i+1}`));
  assert.ok(pages[0].replace(/\s+/g,"").includes("SORASTITCH"),"default wordmark");
});

test("PDF branding: account brand replaces SoraStitch; a pattern's own shop name/link wins",async()=>{
  try{
    setBrandSource(()=>({name:"MoonThread",url:"moonthread.etsy.com"}));
    const pages=await pdfText(blocks(40,30)),all=pages.join(" ");
    // Other shops' covers show the name as written, not SoraStitch's tracked capitals. The footer names the shop too, so it is left out.
    assert.match(pages[0].replaceAll("© MoonThread",""),/MoonThread/,"cover wordmark");
    pages.forEach((t,i)=>assert.ok(t.includes("© MoonThread - "+copyrightLine("moonthread.etsy.com")),`footer on page ${i+1}`));
    assert.doesNotMatch(all,/sorastitch|SORA STITCH/i);
    const mupdf=await import("mupdf"),own=createPatternPdf(blocks(40,30),{...DEFAULT_PDF_SETTINGS,shopName:"Pine Hollow",shopUrl:"pinehollow.com"});
    const ownText=mupdf.Document.openDocument(new Uint8Array(own.output("arraybuffer")),"application/pdf").loadPage(0).toStructuredText("").asText().replace(/\s+/g," ");
    assert.ok(ownText.includes("© Pine Hollow - "+copyrightLine("pinehollow.com")));
    assert.equal((await prepublishCheck(blocks(40,30))).checks.find(c=>c.name==="Copyright footer on every page")?.pass,true);
  }finally{setBrandSource(()=>undefined);}
});

test("a frame picked in cm: cover and pre-publish line in cm, size table in inches and cm",async()=>{
  const p=blocks(75,75);p.pdfSettings={...validatePdfSettings(undefined),units:"cm",display:{kind:"frame",width:15/2.54,height:15/2.54}};
  const cover=(await pdfText(p))[0];
  assert.match(cover,/15×15 cm frame on 14 ct/);
  assert.match(cover,/5\.36" x 5\.36"/);assert.match(cover,/13\.61 x 13\.61 cm/);assert.match(cover,/28\.85 x 28\.85 cm/);
  assert.match(cover,/3" \(7\.62 cm\) margin/);
  const report=await prepublishCheck(p);
  assert.ok(report.checks.find(c=>c.name==="Fits A4 and US Letter")?.pass);assert.match(report.summary,/15×15 cm frame/);
  p.pdfSettings.units="in";
  const inches=(await pdfText(p))[0];
  assert.match(inches,/5\.91×5\.91 frame on 14 ct/);assert.doesNotMatch(inches,/ cm/);
  assert.equal(frameFit(158,158,14,1,undefined,{kind:"frame",width:30/2.54,height:30/2.54},"cm").text,"Fits a 30×30 cm frame on 14 ct");
  assert.equal(frameFit(70,70,14,1,70,{kind:"hoop",width:20/2.54,height:20/2.54},"cm").text,"Fits a 20 cm hoop or a 20.32×20.32 cm frame on 14 ct");
  assert.throws(()=>validatePdfSettings({...DEFAULT_PDF_SETTINGS,units:"mm"}));
});

test("frame fit: frames get ½ inch of room, hoops hold the farthest stitch (corners) with ¾ inch of room",()=>{
  // 60 x 90 full rectangle on 14 ct: 4.29 x 6.43 in, diagonal 7.73 in -> 9-inch hoop; cut to a circle (60 across) -> 6-inch.
  // A not-quite-round design reaching 7.1 in still fits an 8-inch hoop (the Luna moth case).
  assert.equal(frameFit(98,98,14,1,99.4).hoop,8);
  assert.equal(frameFit(60,90,14).text,"Fits a 9-inch hoop or a 5×7 frame on 14 ct");
  assert.equal(frameFit(60,90,14,1,60).hoop,6);
  assert.equal(frameFit(70,70,14,1,70).hoop,6,"a round 70-stitch design in a 6-inch hoop");
  assert.equal(frameFit(100,100,14).frame?.join("x"),"8x8");
  assert.equal(frameFit(60,90,14).frame?.join("x"),"5x7");
  assert.equal(frameFit(100,125,14).frame?.join("x"),"8x10");
  assert.equal(frameFit(91,63,14).frame?.join("x"),"7x5","width × height: a wide design names a 7×5 frame");
  // The editor's picked hoop / frame is named on the cover while the design fits it by the editor's rule.
  assert.equal(frameFit(189,133,14,1,undefined,{kind:"frame",width:14,height:10}).text,"Fits a 14×10 frame on 14 ct");
  assert.equal(frameFit(70,70,14,1,80,{kind:"hoop",width:6,height:6}).text,"Fits a 6-inch hoop or an 8×8 frame on 14 ct");
  assert.equal(frameFit(98,98,14,1,98,{kind:"qsnap",width:8,height:8}).text,"Fits an 8-inch hoop or an 8×8 Q-Snap on 14 ct");
  assert.equal(frameFit(70,98,14,1,undefined,{kind:"frame",width:5,height:7}).frame?.join("x"),"8x8","a picked frame the design outgrew falls back to stock");
  assert.equal(frameFit(28,28,28,2,28).text,"Fits a 3-inch hoop or a 4×6 frame on 28 ct over 2");
  assert.match(frameFit(400,400,14).text,/^Larger than/);
  // hoopSpan: a full rectangle reaches its corners, its circle crop only its width, an outlined motif only its stitches.
  const full=blocks(60,90);
  assert.equal(hoopSpan(full),Math.hypot(60,90));
  assert.ok(Math.abs(hoopSpan(hoopCrop(full))-60)<2);
  const dot=blocks(60,90);dot.cells=dot.cells.map((_,i)=>i===45*60+30?0:-1);
  assert.ok(hoopSpan(dot)<3);
});

test("frame and hoop presets give a design that fits that frame or hoop on any fabric",()=>{
  assert.deepEqual(displayDesignInches("frame",5,7),{width:4.5,height:6.5});
  assert.deepEqual(displayDesignInches("hoop",6),{width:5,height:5});
  assert.deepEqual(displayDesignInches("qsnap",8,8),{width:7,height:7});
  for(const f of FRAME_PRESETS)for(const count of [11,14,16,18]){
    // Rounded down, as the editor does, so the design never outgrows the frame.
    if(f.kind==="qsnap")continue; // a stitching frame, not on the PDF cover
    const d=displayDesignInches(f.kind,f.width,f.height),w=Math.floor(d.width*count),h=Math.floor(d.height*count);
    const fit=frameFit(w,h,count,1,f.kind==="hoop"?w:undefined);
    if(f.kind==="hoop")assert.equal(fit.hoop,f.width,`${f.label} on ${count} ct`);
    else assert.deepEqual([...fit.frame!].sort((x,y)=>x-y),[f.width,f.height].sort((x,y)=>x-y),`${f.label} on ${count} ct`);
  }
  assert.equal(oversizeWarning(120,120),null);
  assert.match(oversizeWarning(121,80)!,/over 120 stitches/);
  assert.match(oversizeWarning(80,125)!,/over 120 stitches/);
});
