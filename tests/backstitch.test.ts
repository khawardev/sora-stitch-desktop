import {test} from "node:test";
import assert from "node:assert/strict";
import {traceBackstitch,backstitchCount,BACKSTITCH_DEFAULTS,bridgeGaps} from "../lib/backstitch";
import {DMC,padPattern,trimPattern,validatePattern} from "../lib/pattern";
import type {Pattern,PixelBuffer} from "../lib/types";

// 200×200 transparent image: a 6px-wide pen stroke (thin at 20 stitches) and a filled 80px square.
function art():PixelBuffer{const w=200,h=200,data=new Uint8ClampedArray(w*h*4);const ink=(x:number,y:number)=>data.set([90,40,20,255],(y*w+x)*4);
  for(let y=20;y<180;y++)for(let x=30;x<36;x++)ink(x,y);
  for(let y=60;y<140;y++)for(let x=100;x<180;x++)ink(x,y);
  return {width:w,height:h,data};}
const conv={width:20,colors:2,crop:false,removeBackground:false,coverage:.22};
test("thin stroke traces as one centre line; filled square as its outline",()=>{
  const paths=traceBackstitch(art(),conv,{...BACKSTITCH_DEFAULTS,minLength:2});
  assert.ok(paths.length>=2,`got ${paths.length} lines`);
  for(const p of paths)for(let i=2;i<p.length;i+=2){const l=Math.hypot(p[i]-p[i-2],p[i+1]-p[i-1]);assert.ok(l>0&&l<=2,"each stitch 0–2 squares");assert.ok(Number.isInteger(p[i])&&Number.isInteger(p[i+1]),"whole holes");}
  const stroke=paths.find(p=>p.every((v,i)=>i%2||v<=4))!;assert.ok(stroke,"pen stroke found");
  assert.ok(stroke.filter((_,i)=>i%2===0).every(x=>x===3),"centre line at x=3 (pixels 30–36 → stitch 3.0–3.6)");
  const square=paths.find(p=>p.some((v,i)=>i%2===0&&v>=10))!;
  const xs=square.filter((_,i)=>i%2===0),ys=square.filter((_,i)=>i%2===1);
  assert.ok(Math.min(...xs)<=11&&Math.max(...xs)>=17&&Math.min(...ys)<=7&&Math.max(...ys)>=13,"outline goes round the square, not through its middle");
});
test("lines setting caps the count; pad/trim keep lines on the same squares",()=>{
  assert.equal(traceBackstitch(art(),conv,{...BACKSTITCH_DEFAULTS,minLength:2,lines:1}).length,1);
  const p:Pattern={version:1,title:"t",width:20,height:20,cells:new Array(400).fill(-1),palette:[DMC[0]],fabricCount:14,strands:2,notes:"",testStitched:false,
    backstitch:{paths:[[5,5,6,6,7,6]],thread:DMC[0],strands:2,settings:BACKSTITCH_DEFAULTS}};
  const padded=padPattern(p,3);assert.deepEqual(padded.backstitch!.paths,[[8,8,9,9,10,9]]);
  const trimmed=trimPattern(validatePattern(padded));assert.deepEqual(trimmed.backstitch!.paths,[[0,0,1,1,2,1]],"backstitch-only design is not trimmed away");
  assert.equal(backstitchCount(trimmed.backstitch),2);
  assert.throws(()=>validatePattern({...p,backstitch:{...p.backstitch!,paths:[[0,0,99,0]]}}));
});
test("PDF prints backstitch lines and names the floss in the key",async()=>{
  const {createPatternPdf}=await import("../lib/pdf"),{jsPDF}=await import("jspdf");
  const texts:string[]=[],lines:number[][]=[];
  (jsPDF as unknown as {API:{events:unknown[]}}).API.events.push(["initialized",function(this:Record<string,(...a:unknown[])=>unknown>){
    const text=this.text,line=this.line;
    this.text=(...a)=>{texts.push(String(a[0]));return text.apply(this,a);};
    this.line=(...a)=>{lines.push(a as number[]);return line.apply(this,a);};
  }]);
  const cells=new Array(400).fill(-1);cells[0]=0;
  const p:Pattern={version:1,title:"Bookmark",width:20,height:20,cells,palette:[DMC[0]],fabricCount:14,strands:2,notes:"",testStitched:false,
    backstitch:{paths:[[2,2,3,3,4,3,5,3]],thread:DMC.find(t=>t.code==="3371")!,strands:2,settings:BACKSTITCH_DEFAULTS}};
  createPatternPdf(p);
  assert.ok(texts.some(t=>/backstitch: DMC 3371 .*2 strands \(3 stitches\)/.test(t.replace(/\n/g," "))),"key names the backstitch floss");
  assert.ok(lines.length>0);
});

test("half holes: lines land on holes or square centres, and validate",()=>{
  const paths=traceBackstitch(art(),conv,{...BACKSTITCH_DEFAULTS,minLength:2,halfHoles:true});
  assert.ok(paths.length>=2);
  for(const p of paths){assert.ok(p.every(v=>Number.isInteger(v*2)));for(let i=2;i<p.length;i+=2)assert.ok(Math.hypot(p[i]-p[i-2],p[i+1]-p[i-1])<=2);}
  assert.ok(paths.some(p=>p.some(v=>v%1)),"uses some centres");
});

test("bridgeGaps joins loose ends a hole away, leaves joined and far ends alone", () => {
  const [a, b, c] = bridgeGaps([[0, 0, 2, 0], [3, 0, 5, 0], [5, 0, 5, 2, 5, 9]]);
  assert.deepEqual(a, [0, 0, 2, 0, 3, 0]);
  assert.deepEqual(b, [3, 0, 5, 0]); // already touches a after its bridge
  assert.deepEqual(c, [5, 0, 5, 2, 5, 9]);
});

test("photos: closed silhouette and the edge between areas, no lines in texture", () => {
  // A grainy disc on transparent: left half dark hair, right half skin.
  const w = 400, data = new Uint8ClampedArray(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    if (Math.hypot(x - 200, y - 200) > 160) continue;
    const grain = (x * 7919 + y * 104729) % 41 - 20, [r, g, b] = x < 200 ? [70, 45, 30] : [225, 170, 140];
    data.set([r + grain, g + grain, b + grain, 255], (y * w + x) * 4);
  }
  const photo = { width: w, height: w, data }, set = { ...conv, width: 80, sampling: "photo" as const };
  const paths = traceBackstitch(photo, set, BACKSTITCH_DEFAULTS), points = paths.flatMap(p => p.flatMap((v, i) => i % 2 ? [] : [[v, p[i + 1]]]));
  const rim = (x: number, y: number) => Math.abs(Math.hypot(x - 40, y - 40) - 32) <= 1.5;
  assert.ok(points.every(([x, y]) => rim(x, y) || Math.abs(x - 40) <= 1.5), "every hole is on the rim or the middle edge");
  assert.ok(points.some(([x, y]) => Math.abs(x - 40) <= 1 && Math.abs(y - 40) <= 4), "middle edge traced");
  const [only] = traceBackstitch(photo, set, { ...BACKSTITCH_DEFAULTS, lines: 1 });
  assert.ok(only.every((v, i) => i % 2 || rim(v, only[i + 1])) && only[0] === only[only.length - 2] && only[1] === only[only.length - 1], "the closed silhouette comes first");
});
