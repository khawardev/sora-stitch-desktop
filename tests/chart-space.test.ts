import test from 'node:test';
import assert from 'node:assert/strict';
import {designBounds,padPattern,trimPattern,MAX_CHART_WIDTH} from '../lib/pattern';
import {fitCanvas} from '../lib/types';
import type {Pattern} from '../lib/types';

const base:Pattern={version:1,title:'T',width:3,height:2,cells:[0,-1,1,-1,0,-1],palette:[{code:'310',name:'Black',hex:'#000000',rgb:[0,0,0]},{code:'321',name:'Red',hex:'#c72b3b',rgb:[199,43,59]}],fabricCount:14,strands:2,notes:'',testStitched:false};

test('padding adds blank stitches on every side and keeps the design in place',()=>{
 const p=padPattern(base,2);
 assert.equal(p.width,7);assert.equal(p.height,6);
 assert.deepEqual(designBounds(p),{left:2,top:2,right:4,bottom:3});
 assert.equal(p.cells[2*7+2],0);assert.equal(p.cells[2*7+4],1);assert.equal(p.cells[3*7+3],0);
 assert.equal(p.cells.filter(c=>c>=0).length,base.cells.filter(c=>c>=0).length);
});

test('padding stops at the chart size limit',()=>{
 const wide={...base,width:MAX_CHART_WIDTH-2,height:1,cells:Array(MAX_CHART_WIDTH-2).fill(0)};
 assert.equal(padPattern(wide,10).width,MAX_CHART_WIDTH);
});

test('oversized canvases scale down proportionally to fit 1200 x 1200 instead of failing',()=>{
 assert.deepEqual(fitCanvas(4900,3262),{width:1200,height:799});
 assert.deepEqual(fitCanvas(300,200),{width:300,height:200});
 // Automatic height: a tall image's height must fit too.
 assert.deepEqual(fitCanvas(1000,undefined,.5),{width:600});
});

test('trimming removes empty edges and undoes padding exactly',()=>{
 assert.deepEqual(trimPattern(padPattern(base,5)).cells,base.cells);
 const empty={...base,cells:Array(6).fill(-1)};
 assert.equal(trimPattern(empty),empty);
});

test('the editor margin is added once and exports trim it off',async()=>{
 const {withEditMargin,EDIT_MARGIN}=await import('../lib/pattern');
 const padded=withEditMargin(base);
 assert.equal(padded.width,base.width+2*EDIT_MARGIN);assert.equal(padded.height,base.height+2*EDIT_MARGIN);
 assert.equal(withEditMargin(padded),padded);
 assert.deepEqual(trimPattern(padded).cells,base.cells);
});
