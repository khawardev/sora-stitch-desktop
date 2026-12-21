import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {conceptLayoutBrief,layoutSeeds,readCompositionLayout} from '../lib/composition-layout';
import {discoveryBrief,conceptDiscoveryBrief} from '../lib/creative-discovery';
import {artworkPrompt,brief,SURPRISE} from '../lib/idea-catalog';
import {artworkPngResponse} from '../lib/artwork-response';
import {convertPixels} from '../lib/pattern';

const settings={theme:SURPRISE,niche:'',count:6,width:100,colors:20,inspiration:'mixed' as const};

test('layout assignments lean to full-coverage shapes while keeping open silhouettes',()=>{
 const seeds=layoutSeeds(12,()=>.42);
 assert.equal(new Set(seeds).size,12);
 assert.equal(seeds.filter(seed=>/^An? /.test(seed)).length,8);
 assert.ok(seeds.some(seed=>!/^An? /.test(seed)));
 const all=new Set([.05,.2,.42,.6,.8,.95].flatMap(n=>layoutSeeds(12,()=>n)));
 for(const shape of ['bookmark panels','postage-stamp','panorama band','full-coverage circle','object silhouette','dense heirloom tapestry'])assert.ok([...all].some(seed=>seed.includes(shape)),shape);
 assert.notDeepEqual(seeds,layoutSeeds(12,()=>.9));
 for(const count of [1,2,3,6,14])assert.equal(layoutSeeds(count).length,count);
 const prompt=discoveryBrief(6,SURPRISE,'Reading',()=>.42);
 const slots=JSON.parse(prompt.slice(prompt.indexOf('[{'),prompt.indexOf('}].')+2)) as {layoutSeed:string}[];
 assert.equal(new Set(slots.map(slot=>slot.layoutSeed)).size,6);
 assert.match(prompt,/layout seed controls arrangement and boundary/);
 assert.match(prompt,/full-coverage shapes/);
 assert.match(conceptDiscoveryBrief(()=>.42),/layout: /);
});

test('concept and image stages preserve explicit negative space and do not force rounded enclosures',()=>{
 const layout='Peaks at upper left, reeds at lower right, a broad transparent winding channel between them.';
 for(const inspiration of ['mixed','scenic'] as const){
  const prompt=artworkPrompt({...settings,inspiration},'An alpine wetland in blue and copper.',readCompositionLayout(layout));
  assert.ok(prompt.includes(`Layout: ${layout}`));
  assert.match(prompt,/transparent (only )?around the outside/);
  assert.doesNotMatch(prompt,/filling a rounded rectangle or circle|framed shape fills/);
  assert.doesNotMatch(brief({...settings,inspiration}),/Only outside the design is transparent|connected colour regions, clear/);
 }
 assert.match(conceptLayoutBrief(),/Preserve the selected idea's layout/);
 assert.equal(readCompositionLayout(undefined),undefined,'older saved concepts remain usable');
 for(const bad of ['',42,null,{},'x'.repeat(1201)])assert.throws(()=>readCompositionLayout(bad),/Invalid composition layout/);
});

test('explicit geometric layouts reach the image prompt without being rounded or replaced',()=>{
 for(const layout of ['A straight-sided square scene with right-angle corners.','A circular woodland scene.','An open asymmetric cluster.']){
  assert.ok(artworkPrompt(settings,'A forest story.',layout).includes(`Layout: ${layout}`));
 }
 // Families with intentionally prescribed geometry still retain it.
 assert.match(artworkPrompt({...settings,inspiration:'holiday-panels'},'A snowy house.'),/square framed panel/);
});

test('transparent channels survive PNG delivery and chart conversion while white subjects remain opaque',async()=>{
 const width=24,height=24,data=Buffer.alloc(width*height*4);
 for(let y=4;y<20;y++)for(let x=3;x<21;x++){
  if(x>=10&&x<14)continue;
  data.set(x<10?[45,75,120,255]:[255,255,255,255],(y*width+x)*4);
 }
 const png=await sharp(data,{raw:{width,height,channels:4}}).png().toBuffer();
 const response=await artworkPngResponse(png,'open-landscape');
 const pixels=await sharp(Buffer.from(await response.arrayBuffer())).ensureAlpha().raw().toBuffer();
 assert.equal(pixels[(12*width+12)*4+3],0,'channel stays transparent');
 assert.equal(pixels[(12*width+17)*4+3],255,'white painted surface stays opaque');
 const pattern=convertPixels({width,height,data:new Uint8ClampedArray(pixels)},{width,colors:2,crop:false,removeBackground:false,coverage:.22});
 for(let y=4;y<20;y++)for(let x=10;x<14;x++)assert.equal(pattern.cells[y*width+x],-1);
 assert.ok(pattern.cells[12*width+17]>=0);
});
