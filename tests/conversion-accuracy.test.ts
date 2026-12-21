import {test} from "node:test";
import assert from "node:assert/strict";
import {convertPixels,colorDistance,deltaE00,rgbToLab,patternStats,trimPattern,withEditMargin,stitchesForInches,inchesForStitches,availableThreads,threadChanges,DMC} from "../lib/pattern";
import {EDITOR_SETTINGS,type ConversionSettings,type PixelBuffer,type Pattern} from "../lib/types";

const base:ConversionSettings={width:12,colors:8,crop:false,removeBackground:false,coverage:.22,autoColors:false};
function image(width:number,height:number,pixel:(x:number,y:number)=>number[]):PixelBuffer{
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set(pixel(x,y),(y*width+x)*4);
  return {width,height,data};
}
// A smooth photo-like test card: hue sweep across, light-to-dark down, with a small dark "eye".
const photo=image(160,160,(x,y)=>x>=56&&x<64&&y>=56&&y<64?[20,15,10,255]:[Math.round(60+180*x/160),Math.round(200-150*y/160),Math.round(90+100*Math.sin(x/25)),255]);
const codes=new Set(DMC.map(t=>t.code));
const usedCodes=(p:Pattern)=>new Set(p.cells.filter(c=>c>=0).map(c=>p.palette[c].code));

test("thread catalogue is valid: unique codes, in-range RGB, hex agrees with RGB, Lab is finite and consistent",()=>{
  assert.equal(codes.size,DMC.length,"duplicate thread codes");
  for(const t of DMC){
    assert.ok(t.code&&t.name,`missing code or name: ${JSON.stringify(t)}`);
    assert.ok(t.rgb.length===3&&t.rgb.every(v=>Number.isInteger(v)&&v>=0&&v<=255),`bad RGB for ${t.code}`);
    assert.equal(t.hex.toLowerCase(),"#"+t.rgb.map(v=>v.toString(16).padStart(2,"0")).join(""),`hex/RGB mismatch for ${t.code}`);
    const lab=rgbToLab(t.rgb);
    assert.ok(lab.every(Number.isFinite)&&lab[0]>=0&&lab[0]<=100.01,`bad Lab for ${t.code}`);
  }
});

test("sRGB → Lab (D65) and CIEDE2000 agree with published reference values",()=>{
  const close=(a:number,b:number,tol:number)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
  const white=rgbToLab([255,255,255]);close(white[0],100,.01);close(white[1],0,.01);close(white[2],0,.01);
  const red=rgbToLab([255,0,0]);close(red[0],53.24,.01);close(red[1],80.09,.02);close(red[2],67.20,.02);
  // Sharma, Wu & Dalal (2005) test pairs, including hue wrap-around and near-neutral cases.
  const pairs:[number[],number[],number][]=[
    [[50,0,0],[50,-1,2],2.3669],
    [[50,2.49,-.001],[50,-2.49,.0009],7.1792],
    [[50,2.5,0],[73,25,-18],27.1492],
    [[60.2574,-34.0099,36.2677],[60.4626,-34.1751,39.4387],1.2644],
    [[90.8027,-2.0831,1.441],[91.1528,-1.6435,.0447],1.4441],
    [[2.0776,.0795,-1.135],[.9033,-.0636,-.5514],.9082],
  ];
  for(const [a,b,expected] of pairs){close(deltaE00(a as never,b as never),expected,1e-4);close(deltaE00(b as never,a as never),expected,1e-4);}
});

test("5 × 7 inches on 14-count Aida is exactly 70 × 98 stitches; fabric count changes inches only",()=>{
  const width=stitchesForInches(5,14),height=stitchesForInches(7,14);
  assert.deepEqual([width,height],[70,98]);
  const p=convertPixels(photo,{...base,width,height,fit:"fit"});
  assert.equal(p.width,70);assert.equal(p.height,98);assert.equal(p.cells.length,70*98);
  const stats=patternStats(p);
  assert.equal(stats.chartInchesWidth,5);assert.equal(stats.chartInchesHeight,7);
  const on18=patternStats({...p,fabricCount:18});
  assert.equal(on18.chartWidth,70);assert.equal(on18.chartHeight,98);
  assert.equal(on18.chartInchesWidth,inchesForStitches(70,18));
});

test("fit keeps a square subject square on a 5:7 canvas and preserves the transparent padding through export trimming",()=>{
  const p=convertPixels(photo,{...base,width:70,height:98,fit:"fit"});
  const stats=patternStats(p);
  assert.equal(stats.width,70);assert.equal(stats.height,70,"subject is not stretched to 5:7");
  assert.ok(p.cells.slice(0,70*14).every(c=>c===-1),"rows above the subject stay unstitched");
  const exported=trimPattern(withEditMargin(p));
  assert.equal(exported.width,70);assert.equal(exported.height,98,"export keeps the requested canvas");
  assert.deepEqual(exported.cells,p.cells);
});

test("crop to fill covers the canvas without stretching, at the chosen crop position",()=>{
  // Left half red, right half blue: a centred 1:2 crop of a square shows both halves equally.
  const split=image(100,100,x=>x<50?[200,30,30,255]:[30,30,200,255]);
  const p=convertPixels(split,{...base,width:20,height:40,fit:"fill",colors:2});
  assert.ok(p.cells.every(c=>c>=0),"fill leaves no gaps");
  const colourAt=(q:Pattern,x:number,y:number)=>q.palette[q.cells[y*q.width+x]].rgb;
  assert.ok(colourAt(p,0,20)[0]>colourAt(p,0,20)[2]&&colourAt(p,19,20)[2]>colourAt(p,19,20)[0]);
  const left=convertPixels(split,{...base,width:20,height:40,fit:"fill",cropX:0,colors:2});
  assert.equal(usedCodes(left).size,1,"cropping at the left edge shows only the red half");
});

test("identical inputs and settings give identical charts",()=>{
  for(const dithering of ["none","floyd-steinberg"] as const){
    const s={...base,width:48,colors:12,sampling:"photo" as const,dithering};
    assert.deepEqual(convertPixels(photo,s),convertPixels(photo,s));
  }
});

test("every colour is a real catalogue thread, within the requested limit, honouring exclusions, inventory and locks",()=>{
  for(const colors of [1,3,6,15]){
    const p=convertPixels(photo,{...base,width:40,colors,sampling:"photo",dithering:"floyd-steinberg"});
    assert.ok(patternStats(p).usedColors<=colors);
    for(const t of p.palette)assert.deepEqual(t,DMC.find(d=>d.code===t.code),"palette entry must be an unmodified catalogue thread");
  }
  const first=convertPixels(photo,{...base,width:40,colors:6,sampling:"photo"});
  const banned=[...usedCodes(first)];
  const without=convertPixels(photo,{...base,width:40,colors:6,sampling:"photo",excludedColors:banned});
  for(const code of usedCodes(without))assert.ok(!banned.includes(code));
  const inventory=["310","B5200","321","797","699","444","720"];
  const limited=convertPixels(photo,{...base,width:40,colors:6,sampling:"photo",dithering:"floyd-steinberg",inventory});
  for(const code of usedCodes(limited))assert.ok(inventory.includes(code));
  assert.equal(availableThreads({inventory}).length,inventory.length);
  const locked=convertPixels(photo,{...base,width:40,colors:4,sampling:"photo",lockedColors:["B5200"]});
  assert.ok(locked.palette.some(t=>t.code==="B5200"),"locked thread kept");
});

test("small high-contrast features keep their own thread",()=>{
  // Undithered: the eye's rescue lives in palette selection, which classic dithering's cluster palette skips.
  const p=convertPixels(photo,{...base,width:40,colors:8,sampling:"photo",dithering:"none"});
  const eye=p.palette[p.cells[15*40+15]];
  assert.ok(rgbToLab(eye.rgb)[0]<25,`dark eye survived as a dark thread (got DMC ${eye.code})`);
});

test("cell assignments, colour counts and legend agree; no unused legend entries",()=>{
  const p=convertPixels(photo,{...base,width:50,colors:10,sampling:"photo",dithering:"floyd-steinberg"});
  const stats=patternStats(p);
  assert.ok(stats.counts.every(n=>n>0),"legend lists only used threads");
  assert.equal(stats.total,p.cells.filter(c=>c>=0).length);
  p.palette.forEach((_,i)=>assert.equal(stats.counts[i],p.cells.filter(c=>c===i).length));
});

test("transparency: hidden pixels never pick colours; partial alpha yields real threads or empty cells; white is kept",()=>{
  assert.throws(()=>convertPixels(image(20,20,()=>[255,0,0,0]),base),/empty|transparent/);
  const half=convertPixels(image(40,40,(x,y)=>x<20?[0,255,0,0]:[200,40,40,Math.round(255*((x+y)%5)/4)]),{...base,colors:4});
  for(const c of half.cells)assert.ok(c===-1||(c>=0&&c<half.palette.length));
  assert.ok(half.palette.every(t=>t.rgb[0]>t.rgb[1]),"invisible green never enters the palette");
  for(let y=0;y<half.height;y++)for(let x=0;x<5;x++)assert.equal(half.cells[y*half.width+x],-1);
  const white=convertPixels(image(24,24,(x)=>x<12?[255,255,255,255]:[20,20,120,255]),{...base,colors:2});
  assert.ok(white.palette.some(t=>rgbToLab(t.rgb)[0]>95),"white areas are stitched in white thread");
  assert.equal(patternStats(white).total,144);
});

test("dithering stays inside image edges and does not leak across transparent gaps",()=>{
  const inventory=["310","B5200"],settings:ConversionSettings={...base,width:30,colors:2,sampling:"photo",dithering:"floyd-steinberg",ditherStrength:1,inventory};
  const grey=(x:number,y:number)=>{const v=Math.round(40+x*1.3+(y%20));return [v,v,v,255];};
  // Left block, a transparent gap, then a right block; the right block must dither as if converted alone.
  const both=convertPixels(image(300,100,(x,y)=>x<140?grey(x,y):x<160?[0,0,0,0]:grey(x-160,y)),settings);
  const alone=convertPixels(image(140,100,(x,y)=>grey(x,y)),{...settings,width:14});
  assert.equal(both.palette.length,2);assert.equal(alone.palette.length,2);
  const code=(p:Pattern,i:number)=>p.cells[i]<0?null:p.palette[p.cells[i]].code;
  for(let y=0;y<both.height;y++){
    for(let x=14;x<16;x++)assert.equal(both.cells[y*30+x],-1);
    for(let x=0;x<14;x++)assert.equal(code(both,y*30+16+x),code(alone,y*14+x));
  }
});

test("thread changes are counted per row",()=>{
  assert.equal(threadChanges({width:3,cells:[0,1,1,-1,0,0]}),1);
});

test("stretch (explicit only) fills the exact 5 × 7 inch canvas on 14-count, changing the image's proportions",()=>{
  const square=image(100,100,()=>[120,80,60,255]);
  const p=convertPixels(square,{...base,width:stitchesForInches(5,14),height:stitchesForInches(7,14),fit:"stretch"});
  const stats=patternStats(p);
  assert.deepEqual([stats.width,stats.height,stats.chartInchesWidth,stats.chartInchesHeight],[70,98,5,7]);
  const fitted=patternStats(convertPixels(square,{...base,width:70,height:98}));
  assert.deepEqual([fitted.width,fitted.height],[70,70],"without stretch the subject keeps its proportions");
});

test("PDF size table matches the app: a 5 × 7 in canvas on 14-count reads 70 × 98 stitches and 5.00 × 7.00 in",async()=>{
  const {createPatternPdf}=await import("../lib/pdf");
  const {DEFAULT_PDF_SETTINGS}=await import("../lib/pdf-settings");
  // A wide subject on a tall canvas: the stitched area (70 × 35) is smaller than the chart.
  const wide=image(200,100,()=>[150,90,60,255]);
  const p=trimPattern(withEditMargin(convertPixels(wide,{...base,width:70,height:98,fit:"fit"})));
  assert.equal(patternStats(p).height,35);
  const doc=createPatternPdf(p,{...DEFAULT_PDF_SETTINGS});
  const cover=(doc.internal.pages as unknown as string[][])[1].join("\n");
  assert.match(cover,/70 stitches wide x 98 stitches high/);
  assert.match(cover,/5" x 7"/);
  assert.match(cover,/11" x 13"/,"fabric = layout size + 3 in margin each side");
});

test("chosen Floyd-Steinberg fills the requested thread count and dithered areas average to the photo", () => {
  const noise=(x:number,y:number)=>((Math.sin(x*12.9898+y*78.233)*43758.5453)%1+1)%1;
  const cell=(x:number,y:number)=>[200+40*y/40+60*noise(x,y)-30,150+50*y/40+60*noise(y,x)-30,x<40?120+50*y/40:220,255].map(v=>Math.max(0,Math.min(255,Math.round(v))));
  const photo=image(160,80,(x,y)=>cell(x>>1,y>>1));
  const p=convertPixels(photo,{...base,width:80,colors:10,sampling:"photo",dithering:"floyd-steinberg"});
  assert.equal(new Set(p.cells.filter(c=>c>=0)).size,10,"every requested thread is used");
  // Each 8×8 block's mean colour (linear light) stays close to the source block's.
  const lin=(v:number)=>{v/=255;return v>0.04045?((v+0.055)/1.055)**2.4:v/12.92;};
  let worst=0,sum=0,n=0;
  for(let by=0;by<p.height;by+=8)for(let bx=0;bx<p.width;bx+=8){
    const a=[0,0,0],b=[0,0,0];
    for(let y=by;y<by+8;y++)for(let x=bx;x<bx+8;x++){const s=cell(x,y),t=p.palette[p.cells[y*p.width+x]].rgb;for(let c=0;c<3;c++){a[c]+=lin(s[c]);b[c]+=lin(t[c]);}}
    const srgb=(v:number)=>255*(v>0.0031308?1.055*v**(1/2.4)-0.055:12.92*v);
    const e=colorDistance(a.map(v=>srgb(v/64)),b.map(v=>srgb(v/64)),"ciede2000");worst=Math.max(worst,e);sum+=e;n++;
  }
  assert.ok(sum/n<4&&worst<10,"8×8 blocks average close to the photo");
});

test("photoChroma softens vivid photo colours before matching; 1 keeps them as photographed", () => {
  const vivid=image(80,40,(x,y)=>[240,165+(x+y)%20,115,255]);
  const chroma=(s:Partial<ConversionSettings>)=>{const p=convertPixels(vivid,{...base,width:40,colors:6,sampling:"photo",dithering:"none",...s});const lab=p.cells.map(c=>rgbToLab(p.palette[c].rgb));return lab.reduce((n,l)=>n+Math.hypot(l[1],l[2]),0)/lab.length;};
  // Thread gamut is coarse here: neighbouring settings can land on the same floss, so compare clearly different strengths.
  assert.ok(chroma({photoChroma:.7})<chroma({photoChroma:1})-2);
});

test("photoLift brightens photo midtones but leaves black and white threads alone", () => {
  const scene=image(60,40,(x,y)=>x<10?[0,0,0,255]:x>=50?[255,255,255,255]:[90+(x+y)%15,110,130,255]);
  const run=(photoLift:number)=>convertPixels(scene,{...base,width:30,colors:8,sampling:"photo",dithering:"none",photoLift});
  const L=(p:ReturnType<typeof run>,x:number)=>{let n=0,t=0;for(let y=0;y<p.height;y++){t+=rgbToLab(p.palette[p.cells[y*p.width+x]].rgb)[0];n++;}return t/n;};
  const flat=run(0),lifted=run(.2);
  assert.ok(L(lifted,15)>L(flat,15)+2,"midtones lighter");
  assert.equal(L(lifted,1).toFixed(1),L(flat,1).toFixed(1),"black stays black");
  assert.equal(L(lifted,28).toFixed(1),L(flat,28).toFixed(1),"white stays white");
});

test("a soft greige wall matches a neutral greige thread, never pink 3861 Cocoa Light", () => {
  const p=convertPixels(image(40,40,()=>[158,146,143,255]),{...base,width:12,colors:1,sampling:"photo",photoChroma:.85});
  assert.notEqual(p.palette[0].code,"3861");
  assert.ok(["414","647","646","3023","3022","452"].includes(p.palette[0].code),`got ${p.palette[0].code}`);
});

test("classic photo dithering keeps skin and a navy suit their own colours (blurred ΔE00, 24 and 32 threads)", () => {
  // Warm face on a navy field under a pale sky. Classic dithering matched by plain RGB distance scattered off-hue threads: 4.2 / 2.3.
  const card=image(240,240,(x,y)=>{const r=Math.hypot(x-120,y-110);return y<40?[205+y/4,208+y/4,212,255]:r<70?[200-r*.6,150-r*.6,120-r*.5,255]:[25+x/30,30+y/40,58+x/20,255];});
  for(const [colors,max] of [[24,3],[32,2.1]]){
    const p=convertPixels(card,{...EDITOR_SETTINGS,dithering:"classic",width:60,colors,sampling:"photo"}),W=p.width,H=p.height,k=240/W;
    const src=(x:number,y:number)=>{const i=(Math.floor((y+.5)*k)*240+Math.floor((x+.5)*k))*4;return [...card.data.slice(i,i+3)];};
    const blur=(get:(x:number,y:number)=>number[],x:number,y:number)=>{const s=[0,0,0];let n=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=W||yy>=H)continue;get(xx,yy).forEach((v,c)=>s[c]+=v);n++;}return s.map(v=>v/n);};
    let sum=0;for(let y=0;y<H;y++)for(let x=0;x<W;x++)sum+=deltaE00(rgbToLab(blur(src,x,y)),rgbToLab(blur((xx,yy)=>p.palette[p.cells[yy*W+xx]].rgb,x,y)));
    assert.ok(sum/(W*H)<max,`${colors} threads: blurred ΔE ${(sum/(W*H)).toFixed(2)}`);
  }
});
