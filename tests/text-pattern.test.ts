import {test} from "node:test";
import assert from "node:assert/strict";
import {composeText,pixelTextMask,schemeThreads,TEXT_SCHEMES,type TextBorder} from "../lib/text-pattern";
import {FONT_5X7} from "../lib/pixel-font";
import {validatePattern} from "../lib/pattern";

const [text,borderThread,effectThread]=schemeThreads(TEXT_SCHEMES[0].codes);
const base={border:"none" as TextBorder,padding:1,effect:"none" as const,text,borderThread,effectThread,title:"Hi",fabricCount:14};
const mask=pixelTextMask("Hi",FONT_5X7,7);
const draw=(p:ReturnType<typeof composeText>)=>Array.from({length:p.height},(_,y)=>p.cells.slice(y*p.width,(y+1)*p.width).map(c=>c<0?".":String(c)).join("")).join("\n");

test("every colour scheme uses real DMC threads",()=>{for(const s of TEXT_SCHEMES)assert.equal(schemeThreads(s.codes).filter(Boolean).length,3,s.name);});
test("pixel text: 'Hi' is 7 rows, trimmed, with a 2-square fabric margin",()=>{
  assert.equal(mask.height,7);
  const p=validatePattern(composeText(mask,base));
  assert.equal(p.height,11);assert.equal(p.palette.length,1);assert.equal(p.cells.filter(c=>c===0).length,mask.mask.reduce((n,v)=>n+v,0));
});
test("outline rings the letters; shadow sits down-right",()=>{
  const o=composeText(mask,{...base,effect:"outline"}),s=composeText(mask,{...base,effect:"shadow"});
  assert.equal(o.palette.length,2);assert.equal(o.height,13);
  // No text square touches fabric directly in outline mode.
  for(let i=0;i<o.cells.length;i++)if(o.cells[i]===0)for(const d of [-1,1,-o.width,o.width])assert.notEqual(o.cells[i+d],-1,draw(o));
  const sy=s.cells.findIndex(c=>c===1),ty=s.cells.findIndex(c=>c===0);assert.ok(sy>ty,"shadow starts below the first text row");
});
for(const border of ["square","double","rounded","oval","circle","heart"] as TextBorder[])test(`${border} border encloses the text without touching it`,()=>{
  const p=validatePattern(composeText(mask,{...base,border,padding:1}));
  const textAt=p.cells.map((c,i)=>c===0?i:-1).filter(i=>i>=0),borderAt=new Set(p.cells.map((c,i)=>c===1?i:-1).filter(i=>i>=0));
  assert.ok(borderAt.size>8,draw(p));
  // From each text square, walking left/right/up/down meets the border before the chart edge.
  for(const i of textAt){const x=i%p.width,y=Math.floor(i/p.width);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){let cx=x,cy=y,hit=false;while(cx>=0&&cy>=0&&cx<p.width&&cy<p.height){if(borderAt.has(cy*p.width+cx)){hit=true;break;}cx+=dx;cy+=dy;}assert.ok(hit,`${border}:\n${draw(p)}`);}
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])assert.ok(!borderAt.has((y+dy)*p.width+x+dx),`padding kept:\n${draw(p)}`);}
});

test("font stitches: half-covered squares, one-square hairlines, no edge fuzz or overshoot nubs",async()=>{
  const {pickTextStitches}=await import("../lib/text-raster");
  const pick=(rows:number[][])=>{const r=pickTextStitches(rows.flat(),rows[0].length,rows.length);return rows.map((row,y)=>row.map((_,x)=>r[y*row.length+x]?"#":".").join("")).join("\n");};
  // A hairline split evenly over two columns keeps one; a faint edge beside a solid stem is dropped.
  assert.equal(pick([[0,.3,.3,0,.3,.9],[0,.3,.3,0,.3,.9],[0,.3,.3,0,.3,.9]]),".#...#\n.#...#\n.#...#");
  // Overshoot under a solid row (faint, nothing continues it) is not a stitch.
  assert.equal(pick([[.9,.9,.9],[.1,.3,.1]]),"###\n...");
  // A thin stroke broken by one faint square is rejoined.
  assert.equal(pick([[0,0,0],[.9,.25,.9],[0,0,0]]),"...\n###\n...");
  // A hairline straddling two rows (bottom of a Playfair "0") closes in line with its stroke, not as a nub below.
  assert.equal(pick([[.85,.2,.14,.8],[.06,.21,.21,.05]]),"####\n....");
});
