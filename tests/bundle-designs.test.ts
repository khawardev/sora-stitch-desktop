import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSetPlan,setDesignScene,setRequest} from '../lib/bundle-designs';

test('set request asks for one cohesive set of the right size',()=>{
 const text=setRequest(6,'spooky cats',['Black Cat Witch']);
 assert.match(text,/exactly 6 mini cross stitch designs/);assert.match(text,/spooky cats/);assert.match(text,/Black Cat Witch/);
 assert.doesNotMatch(setRequest(4,'',[]),/Do not repeat/);
});

test('plan is cleaned and trimmed to the count',()=>{
 const plan=normalizeSetPlan({name:' Spooky  Cats ',look:'Flat.',designs:[{title:'A',prompt:'a cat'},{title:'',prompt:'x'},{title:'B',prompt:'b cat'},{title:'C',prompt:'c cat'}]},2);
 assert.equal(plan.name,'Spooky Cats');assert.deepEqual(plan.designs.map(d=>d.title),['A','B']);
 assert.throws(()=>normalizeSetPlan({designs:[]},4),/No usable/);
});

test('each design scene carries the shared look',()=>{
 const scene=setDesignScene({name:'Spooky Cats',look:'Thin charcoal outline, orange and purple palette.'},{title:'A',prompt:'A cat in a witch hat.'},1,6);
 assert.match(scene,/^A cat in a witch hat\./);assert.match(scene,/design 2 of 6 in the matching "Spooky Cats"/);assert.match(scene,/charcoal outline/);
});
