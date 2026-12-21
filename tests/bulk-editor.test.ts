import test from 'node:test';
import assert from 'node:assert/strict';
import {copyRangeErrors,generateCopyInRange,missingCopyFields,validRange,copyInstructions,copyPrompt,DEFAULT_TITLE,DEFAULT_DESCRIPTION,frame,itemNumber,layerBox,listingCsv,listingText,parseKeywords,RATIOS,TYPICAL_USAGE,usageCost} from '../lib/bulk-editor';

const ratio=(id:string)=>RATIOS.find(r=>r.id===id)!;

test('cover crops the centre to the ratio and contain pads it',()=>{
 assert.deepEqual(frame(1200,800,ratio('original'),'cover'),{width:1200,height:800,sx:0,sy:0,sw:1200,sh:800,dx:0,dy:0,dw:1200,dh:800});
 const square=frame(1200,800,ratio('1:1'),'cover');
 assert.equal(square.width,800);assert.equal(square.height,800);assert.equal(square.sx,200);assert.equal(square.sw,800);
 const fit=frame(1200,800,ratio('1:1'),'contain');
 assert.equal(fit.width,1200);assert.equal(fit.height,1200);assert.equal(fit.dy,200);assert.equal(fit.dh,800);
 const big=frame(8000,4000,ratio('original'),'cover');
 assert.equal(big.width,4000);assert.equal(big.height,2000);assert.equal(big.dw,4000);
});

test('a logo layer keeps its centre and width share on any canvas',()=>{
 const box=layerBox({id:'a',src:'',name:'',aspect:.5,x:.5,y:.5,w:.2,opacity:1},1000,500);
 assert.deepEqual(box,{x:400,y:200,w:200,h:100});
});

test('numbering, listing text and CSV',()=>{
 assert.equal(itemNumber(21,0),21);assert.equal(itemNumber(21,4),25);assert.equal(itemNumber(-3,0),0);
 assert.match(listingText(7,{title:'T',description:'D'}),/#7\nTitle: T\n\nDescription:\nD/);
 const csv=listingCsv([{n:1,file:'1.jpg',source:'a.png',copy:{title:'Say "hi"',description:'x,y'}}]);
 assert.ok(csv.startsWith('﻿"Index"'));
 assert.match(csv,/"1","1.jpg","a.png","Say ""hi""","x,y"/);
 assert.deepEqual(parseKeywords('a, b\nb ,, c'),['a','b','c']);
});

test('cost follows GPT-5.5 list prices',()=>{
 assert.equal(usageCost('gpt-5.5',{input_tokens:1_000_000,output_tokens:1_000_000}),35);
 assert.equal(usageCost('gpt-5.5-2026-04-23',{input_tokens:1_000_000,input_tokens_details:{cached_tokens:1_000_000}}),.5);
 assert.equal(usageCost('unknown',{input_tokens:1}),null);
 const typical=usageCost('gpt-5.5',TYPICAL_USAGE)!;
 assert.ok(typical>.006&&typical<.012);
});


test('missing copy includes partially filled and whitespace-only rows', () => {
 assert.deepEqual(missingCopyFields(), ['title', 'description']);
 assert.deepEqual(missingCopyFields({title:'My own title',description:'  '}), ['description']);
 assert.deepEqual(missingCopyFields({title:'',description:'My own description'}), ['title']);
 assert.deepEqual(missingCopyFields({title:'Title',description:'Description'}), []);
});

test('optional guidance does not replace seller-selected character ranges', () => {
 assert.ok(validRange(DEFAULT_TITLE,140));
 assert.ok(!validRange({min:60,max:55},140));
 assert.ok(!validRange({min:1,max:141},140));
 assert.match(copyInstructions(DEFAULT_TITLE,DEFAULT_DESCRIPTION), /55-60 characters/);
 assert.match(copyInstructions(DEFAULT_TITLE,DEFAULT_DESCRIPTION), /150-200 characters/);
 assert.equal(copyPrompt('',[],'image.png'), 'Image file name (a hint only): image.png');
 assert.deepEqual(copyRangeErrors({title:'a'.repeat(55),description:'b'.repeat(200)},DEFAULT_TITLE,DEFAULT_DESCRIPTION), []);
 assert.equal(copyRangeErrors({title:'a'.repeat(61),description:'b'.repeat(149)},DEFAULT_TITLE,DEFAULT_DESCRIPTION).length,2);
 assert.deepEqual(copyRangeErrors({title:'🌸'.repeat(55),description:'b'.repeat(150)},DEFAULT_TITLE,DEFAULT_DESCRIPTION), []);
});

test('out-of-range copy is retried with feedback and never silently truncated', async () => {
 const feedbacks: string[] = [];
 const copy = await generateCopyInRange(async feedback => {
  feedbacks.push(feedback);
  return {title:'t'.repeat(feedback ? 56 : 61),description:'d'.repeat(160)};
 }, DEFAULT_TITLE, DEFAULT_DESCRIPTION, ['title','description']);
 assert.equal(copy.title.length,56);
 assert.equal(feedbacks.length,2);
 assert.match(feedbacks[1], /title: 61 characters/);
 let attempts=0;
 await assert.rejects(generateCopyInRange(async () => {attempts++;return {title:'short',description:'short'};},DEFAULT_TITLE,DEFAULT_DESCRIPTION,['title','description']), /after 3 attempts/);
 assert.equal(attempts,3);
 // Completing a description must not reject or replace an existing custom title.
 assert.deepEqual(await generateCopyInRange(async () => ({title:'unused',description:'d'.repeat(150)}),DEFAULT_TITLE,DEFAULT_DESCRIPTION,['description']), {title:'unused',description:'d'.repeat(150)});
});
