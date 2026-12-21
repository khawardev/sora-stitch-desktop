import test from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from '@napi-rs/canvas';
import {applySwaps,coverSize,createInteriorPdf,insideMargin,maxPages,printedPages,spineHasText,spineWidth,TRIMS,type Trim} from '../lib/kdp';
import type {Pattern} from '../lib/types';

// The interior renders stitched previews on a canvas; @napi-rs/canvas stands in for the browser's.
(globalThis as unknown as {document:unknown}).document={createElement:()=>createCanvas(1,1)};
const pattern=(i:number,w=40,h=36):Pattern=>({version:1,title:`Design ${i}`,width:w,height:h,cells:Array.from({length:w*h},(_,k)=>(k+i)%7===0?-1:(k+i)%5),
 palette:['310','321','666','797','3865'].map((code,j)=>({code,name:`Colour ${code}`,hex:'#000000',rgb:[j*50,90,200-j*40],half:j===4})),fabricCount:14,strands:2,notes:'',testStitched:false});
const info=(trim:Trim)=>({title:'Mini | Cross Stitch',subtitle:'Test',author:'Tester',trim,paper:'premium-color' as const,isbn:'978-1-23456-789-7',links:'Instagram: @shop'});

test('cover size matches KDP calculator (8.5x11, 100 pages, standard colour)',()=>{
 const c=coverSize('8.5x11',100,'standard-color');
 assert.ok(Math.abs(spineWidth(100,'standard-color')-0.2252)<1e-9);
 assert.ok(Math.abs(c.width-17.4752)<1e-3);
 assert.equal(c.height,11.25);
});

test('KDP page limits, gutter bands and spine text',()=>{
 assert.equal(maxPages('6x9','bw-cream'),776);assert.equal(maxPages('8.5x11','premium-color'),590);assert.equal(maxPages('8.5x11','bw-cream'),550);
 assert.equal(maxPages('8.25x8.25','bw-white'),800);assert.equal(maxPages('8.27x11.69','standard-color'),0);assert.equal(maxPages('7x10','standard-color'),600);
 assert.equal(insideMargin(150),.375);assert.equal(insideMargin(151),.5);assert.equal(insideMargin(828),.875);
 assert.equal(spineHasText(79,'bw-cream'),false);assert.equal(spineHasText(100,'premium-color'),false);assert.equal(spineHasText(200,'premium-color'),true);
});

for(const trim of ['6x9','8.5x11'] as Trim[]) test(`interior ${trim}: trim-size pages, KDP minimum, no blank filler, no annotations, lines ≥ 0.75 pt, gutter fits page count`,async()=>{
 const patterns=Array.from({length:30},(_,i)=>pattern(i));
 const book=createInteriorPdf(patterns,info(trim));
 assert.ok(book.total>=24);assert.equal(printedPages(book.total)%2,0);assert.equal(printedPages(book.total)-book.total,book.total%2);
 assert.equal(book.patternPages.length,30);
 // Each chart opens on a left page facing its specs; narrow trims spill to a third page, then a notes page keeps the next chart on the left.
 assert.ok(book.patternPages.every(pg=>pg%2===0),'charts on left pages');
 assert.ok(book.patternPages.every((pg,i)=>!i||(trim==='6x9'?[2,4]:[2]).includes(pg-book.patternPages[i-1])),'two pages per design (four on narrow trims)');
 assert.deepEqual(book.sections.slice(0,11).map(s=>s[0]),['Title page','Copyright','Contents','Welcome','A Guide to the Collection','Tools & Materials','Preparing to Stitch','How to Cross Stitch','Stitching Habits','Thread Shopping List','Pattern Index']);
 assert.ok(book.sections[10][1]<book.patternPages[0]);
 assert.deepEqual(book.sections.filter(s=>s[1]>book.patternPages[29]).map(s=>s[0]).slice(0,3),['Finishing & Display','Troubleshooting','My Stitching Journal']);
 assert.ok(!book.sections.some(s=>s[0]==='Digital Downloads'),'no QR page without links');
 const raw=book.doc.output();
 assert.ok(/\/BaseFont \/Inter/.test(raw)&&!/Manrope/.test(raw),'body text is Inter');
 const mupdf=await import('mupdf');
 const doc=new mupdf.PDFDocument(new Uint8Array(book.doc.output('arraybuffer')));
 assert.equal(doc.countPages(),book.total);
 const [w,h]=TRIMS[trim];
 for(let i=0;i<doc.countPages();i++){
  const page=doc.findPage(i),box=page.get('MediaBox');
  assert.ok(Math.abs(box.get(2).asNumber()-w*72)<.01&&Math.abs(box.get(3).asNumber()-h*72)<.01,`page ${i+1} size`);
  assert.ok(!page.get('Annots').isArray(),`page ${i+1} has annotations`);
  const content=page.get('Contents');
  const streams=content.isArray()?Array.from({length:content.length},(_,k)=>content.get(k)):[content];
  for(const s of streams) for(const m of s.readStream().asString().matchAll(/(?:^|\s)([\d.]+) w(?=\s)/g)) assert.ok(+m[1]>=.75-1e-6,`page ${i+1}: line width ${m[1]} pt`);
 }
 assert.ok(insideMargin(printedPages(book.total))<=insideMargin(30*2+12));
});

test('interior: valid download links get a Digital Downloads QR page, other text is ignored',()=>{
 const book=createInteriorPdf([pattern(1),pattern(2),pattern(3)],info('6x9'),undefined,['https://example.com/a','not a link']);
 assert.ok(book.sections.some(s=>s[0]==='Digital Downloads'));
 assert.ok(!createInteriorPdf([pattern(1)],info('6x9'),undefined,['ftp://x']).sections.some(s=>s[0]==='Digital Downloads'));
});

test('interior: too many pages for the trim is rejected',()=>{
 assert.throws(()=>createInteriorPdf(Array.from({length:600},(_,i)=>pattern(i,10,10)),info('8.5x11')),/limit/);
});

test('book-wide thread swaps: replace, merge into an existing thread, and chain in order',()=>{
  const t=(code:string,hex='#000000')=>({code,name:code,hex,rgb:[0,0,0]});
  const p:Pattern={version:1,title:'x',width:3,height:1,cells:[0,1,-1],palette:[t('310'),t('321')],fabricCount:14,strands:2,notes:'',testStitched:true};
  const replaced=applySwaps(p,[['321',t('666')]]);
  assert.deepEqual(replaced.palette.map(x=>x.code),['310','666']); assert.deepEqual(replaced.cells,[0,1,-1]); assert.equal(replaced.testStitched,false);
  assert.deepEqual(applySwaps(p,[['321',t('310')]]).cells,[0,0,-1]);
  assert.equal(applySwaps(p,[['999',t('666')]]),p);
  const chained=applySwaps(p,[['321',t('666')],['310',t('666')]]);
  assert.deepEqual(chained.cells.map(c=>c<0?'':chained.palette[c].code),['666','666','']);
});
test('A+ collection grid: staggered rows hold every design inside the image without overlap',async()=>{
  const {collectionGrid}=await import('../lib/kdp-aplus');
  for(const n of [1,7,50,100]){
    const {size,cells}=collectionGrid(n,1940,1200);
    assert.equal(cells.length,n);
    assert.ok(cells.every(c=>c.x>=0&&c.y>=0&&c.x+size<=1940+1e-6&&c.y+size<=1200+1e-6),`fits (${n})`);
    assert.equal(new Set(cells.map(c=>`${Math.round(c.x)},${Math.round(c.y)}`)).size,n,`no overlap (${n})`);
  }
});
