import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crispPixelRatio} from '../lib/render';
test('canvas scale keeps every stitch cell on whole device pixels',()=>{
 for(const [cell,dpr] of [[14,2],[11,2],[22,1.5],[60,2],[3.75,2],[.5,1]]){
  const ratio=crispPixelRatio(cell,40*cell+56,48*cell+56,dpr,64_000_000);
  assert.ok(Number.isInteger(Math.round(cell*ratio*1e6)/1e6),`cell ${cell} at ${dpr}x`);
  assert.ok(cell*ratio<=Math.max(1,cell*dpr)+1e-9);
 }
 assert.equal(crispPixelRatio(60,40*60+56,48*60+56,2,64_000_000),2,'zoomed-in canvas keeps full screen density');
 assert.ok(crispPixelRatio(60,40*60+56,48*60+56,2,16_000_000)<2,'small-memory devices stay within budget');
});

import {mockupPitch} from '../lib/mockup';
test('mockup zooms the motif to fill 80% of the fabric',()=>{
 assert.equal(mockupPitch(60,40,800),800/60,'longer side spans the box');
 assert.equal(mockupPitch(12,12,800),800/12,'small motifs are zoomed in, not left small');
 assert.equal(mockupPitch(50,50,800,800,460,25),16,'a round motif in a hoop still fills 80%');
 assert.ok(mockupPitch(50,50,800,800,460,35)*35<=460+1e-9,'the farthest stitch stays inside the hoop');
 assert.equal(mockupPitch(1000,1000,800),2,'huge charts never drop below 2px');
 assert.equal(mockupPitch(60,40,1000,600),15,'a rectangular frame fits both sides');
});

import {shopColours} from '../lib/mockup';
test('shop-style mockups take frame and backdrop colours from the design',()=>{
 const thread=(rgb:number[])=>({code:'x',name:'x',hex:'#000',rgb:rgb as [number,number,number]});
 const p={version:1 as const,title:'t',width:4,height:1,cells:[0,0,1,2],palette:[thread([250,250,250]),thread([200,30,40]),thread([30,120,60])],fabricCount:14,strands:2,notes:'',testStitched:false};
 const {frame,backdrop}=shopColours(p);
 assert.deepEqual(frame,[200,30,40],'the strong red accent paints the frame, not the dominant white');
 assert.deepEqual(backdrop,[30,120,60],'a clearly different hue styles the backdrop');
 assert.deepEqual(shopColours({...p,cells:[0,0,0,0]}).frame,[46,66,112],'all-neutral designs fall back to navy');
});

import {encodeWithinBudget} from '../lib/mockup';
test('mockup export picks the highest JPEG quality that fits the size budget',async()=>{
 const sizes:Record<number,number>={0.9:2_400_000,0.85:1_300_000,0.8:850_000,0.74:600_000};
 const tried:number[]=[];
 const blob=await encodeWithinBudget(async q=>{tried.push(q);return new Blob([new Uint8Array(sizes[q]??300_000)]);},900_000,[0.9,0.85,0.8,0.74]);
 assert.equal(blob.size,850_000,'first quality under budget wins');
 assert.deepEqual(tried,[0.9,0.85,0.8],'stops encoding once it fits');
 const fallback=await encodeWithinBudget(async q=>new Blob([new Uint8Array(q===0.5?1_000_000:2_000_000)]),900_000,[0.9,0.5]);
 assert.equal(fallback.size,1_000_000,'never fitting returns the smallest attempt');
});
