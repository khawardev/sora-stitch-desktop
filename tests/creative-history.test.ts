import {test} from 'node:test';
import assert from 'node:assert/strict';
import {repeats,uniqueIdeas,recentHistory,readCreativeHistory,pastTitles,readPastTitles,MAX_PAST_TITLES,repeatedFromVerdicts} from '../lib/creative-history';
const old={title:'Pumpkin-reading cat',description:'A black cat reads a spell book beside a pumpkin lantern.'};
test('duplicates include normalized titles and renamed similar designs',()=>{
 assert.equal(repeats({...old,title:'PUMPKIN reading CAT!!'},[old]),true);
 assert.equal(repeats({title:'Bookish kitten',description:'A black cat reads a spell book beside a pumpkin lantern'},[old]),true);
 assert.equal(repeats({title:'Moonlit owl',description:'An owl balances a witch hat on a crescent moon'},[old]),false);
});
test('retries replace repeated results and duplicates inside a batch',async()=>{
 let calls=0;
 const fresh={title:'Moonlit owl',description:'An owl balances a witch hat on a crescent moon'};
 const other={title:'Dancing skeleton',description:'A skeleton dances while carrying a candy bucket'};
 const result=await uniqueIdeas(2,[old],async(missing,avoid)=>{calls++;assert.ok(avoid.includes(old));return calls===1?[old,fresh,fresh]:[other];});
 assert.deepEqual(result,[fresh,other]);assert.equal(calls,2);
});
test('persistent duplicates fail after bounded retries instead of being displayed',async()=>{
 let calls=0;await assert.rejects(uniqueIdeas(1,[old],async()=>{calls++;return [old];}),/fresh ideas/);assert.equal(calls,5);
});
test('history sent to API is bounded while local history remains unchanged',()=>{
 const all=Array.from({length:100},(_,i)=>({title:`idea ${i}`,description:'x'.repeat(300)}));
 const recent=recentHistory(all);assert.equal(recent.length,40);assert.equal(recent[0].title,'idea 60');assert.equal(recent[0].description.length,300);assert.equal(all.length,100);
 assert.equal(readCreativeHistory(recent).length,40);assert.throws(()=>readCreativeHistory(all));assert.deepEqual(readCreativeHistory(undefined),[]);
});

test('semantic review rejects reworded core designs and retries with exclusions',async()=>{
 const renamed={title:'Autumn storytime kitten',description:'A kitten studies magical pages alongside a glowing gourd.'};
 const fresh={title:'Folk harvest basket',description:'An interwoven basket balances a geometric sheaf of wheat.'};
 let calls=0;
 const result=await uniqueIdeas(1,[old],async(missing,avoid)=>{calls++;if(calls===2)assert.ok(avoid.includes(renamed));return calls===1?[renamed]:[fresh];},async candidates=>candidates[0]?.title===renamed.title?[0]:[]);
 assert.deepEqual(result,[fresh]);assert.equal(calls,2);
});
test('semantic checker can reject within-batch repetitions and fails closed on invalid feedback',async()=>{
 const a={title:'Pressed fern brooch',description:'A brass brooch encloses a flowing fern frond.'};
 await assert.rejects(uniqueIdeas(1,[],async()=>[a],async()=>[10]),/Invalid freshness/);
 await assert.rejects(uniqueIdeas(1,[],async()=>[a],async()=>[0]),/fresh ideas/);
});

test('older idea titles are sent compactly and validated',()=>{
 const history=Array.from({length:400},(_,i)=>({title:`Idea ${i} ${'x'.repeat(100)}`,description:'d'}));
 const titles=pastTitles(history);
 assert.equal(titles.length,MAX_PAST_TITLES);assert.ok(titles.every(t=>t.length<=80));assert.match(titles.at(-1)!,/^Idea 359 /);
 assert.deepEqual(pastTitles(history.slice(0,40)),[]);
 assert.deepEqual(readPastTitles(titles),titles);
 assert.throws(()=>readPastTitles(Array(MAX_PAST_TITLES+1).fill('a')));assert.throws(()=>readPastTitles([1]));
});

test('freshness verdicts tolerate odd reviewer output instead of failing the batch',()=>{
 assert.deepEqual(repeatedFromVerdicts([{label:'C1',repeated:false},{label:'C2',repeated:true}],2),[1]);
 assert.deepEqual(repeatedFromVerdicts([{label:'C3',repeated:true},{label:'P1',repeated:true},{label:'c2 ',repeated:true}],2),[1],'unknown and out-of-range labels are ignored');
 assert.deepEqual(repeatedFromVerdicts(undefined,1),[]);
 assert.deepEqual(repeatedFromVerdicts([{label:'C1'}],1),[],'a missing verdict counts as fresh');
});

test('a batch that runs out of passes returns the fresh ideas it found',async()=>{
 const old={title:'Bat lineup',description:'Four bats in capes'},fresh={title:'Pumpkin patch kittens',description:'Kittens dressed as pumpkins'};
 let calls=0,asked=0;
 const result=await uniqueIdeas(3,[old],async(missing)=>{calls++;asked=Math.max(asked,missing);return calls===1?[fresh,old]:[old];});
 assert.deepEqual(result,[fresh]);
 assert.equal(asked,5,'spare ideas are requested');
});
