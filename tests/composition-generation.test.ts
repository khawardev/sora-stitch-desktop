import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freshComposition, repeatsComposition} from '../lib/composition-generation';
import {repeats} from '../lib/creative-history';
import type {Concept} from '../lib/idea-catalog';

const composition='A black cat reads a spell book beside a pumpkin lantern, facing left.';
const history=[{title:'Bookish cat',description:composition}];
const concept=(composition:string):Concept=>({title:'Bookish cat',composition,prompt:composition,palette:['Black','Orange']});

test('shared subject words and titles allow a new composition to reach semantic review',async()=>{
 const changed=composition.replace('facing left','facing right');
 assert.equal(repeats({title:changed,description:changed},history.map(h=>({title:h.description,description:h.description}))),true,'regression: the old word-overlap check rejected a different pose');
 assert.equal(repeatsComposition(changed,history),false);
 let reviewed=false;
 const result=await freshComposition(history,async()=>concept(changed),async(candidate,prior)=>{
  reviewed=true;assert.equal(candidate.title,history[0].title);assert.deepEqual(prior,history);return false;
 });
 assert.equal(result.composition,changed);assert.equal(reviewed,true);
});

test('literal and semantic duplicates feed back into the next generation',async()=>{
 const paraphrase='A left-facing black kitten studies a magical book next to a glowing gourd.';
 const fresh='Seen from above, the cat stretches across an open spell book with the pumpkin at its feet.';
 let calls=0,reviews=0;
 const result=await freshComposition(history,async(avoid,attempt)=>{
  calls++;assert.equal(attempt,calls-1);
  if(attempt===0)return concept(composition.toUpperCase()+'!');
  assert.ok(avoid.some(h=>h.description===composition.toUpperCase()+'!'));
  if(attempt===1)return concept(paraphrase);
  assert.ok(avoid.some(h=>h.description===paraphrase));return concept(fresh);
 },async candidate=>{reviews++;return candidate.description===paraphrase;});
 assert.equal(result.composition,fresh);assert.equal(calls,3);assert.equal(reviews,2);
 assert.equal(history.length,1,'request history is not mutated');
});

test('persistent duplicates still fail after bounded retries',async()=>{
 let calls=0;
 await assert.rejects(freshComposition(history,async()=>{calls++;return concept(composition);},async()=>{assert.fail('literal duplicate needs no reviewer');}),/fresh composition/);
 assert.equal(calls,3);
});

test('invalid concepts and provider failures never continue to image generation',async()=>{
 await assert.rejects(freshComposition([],async()=>concept(''),async()=>false),/No usable concept/);
 await assert.rejects(freshComposition([],async()=>{throw new Error('OpenAI usage limit reached.');},async()=>false),/usage limit/);
});
