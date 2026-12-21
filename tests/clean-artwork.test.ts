import test from 'node:test';
import assert from 'node:assert/strict';
import {artworkPrompt,cleanStyle,CLEAN_ARTWORK,matchingArtworkPrompt} from '../lib/idea-catalog';

test('artwork prompts always ask for clean source art',()=>{
 const settings={theme:'Halloween',niche:'',count:1,width:40,colors:6,detail:2,inspiration:'cute-cozy' as const};
 assert.ok(artworkPrompt(settings,'A kitten in a pumpkin').endsWith(CLEAN_ARTWORK));
 assert.ok(matchingArtworkPrompt({piece:'a round motif',style:'cross-stitched warm oranges',aspect:1,stitchWidth:40,colors:6,filled:false,lettering:false},'A bat').includes(CLEAN_ARTWORK));
});

test('styles learned from embroidery photos lose their embroidery words',()=>{
 assert.equal(cleanStyle('Cute cross-stitch kittens, stitched outlines on Aida, warm palette.'),'Cute kittens, outlines on, warm palette.');
 const custom={label:'Stitchy',guidance:'g',style:'Embroidered pixel look with cross stitch texture',rules:'r'};
 const prompt=artworkPrompt({theme:'Halloween',niche:'',count:1,width:40,colors:6,inspiration:'custom-stitchy',customStyle:custom},'A ghost');
 assert.doesNotMatch(prompt.split('Output quality')[0],/cross stitch|embroidered|pixel/i);
});

test('hoops and frames in the inspiration never become part of a same-style design',async()=>{
 const {designOnly}=await import('../lib/idea-catalog');
 assert.equal(designOnly('A small autumn motif. It sits inside a wooden embroidery hoop with an orange ring.'),'A small autumn motif.');
 const prompt=matchingArtworkPrompt({piece:'A cute Halloween icon centred in a circular hoop frame.',style:'purple and orange',aspect:1,stitchWidth:38,colors:10,filled:false,lettering:false},'A spell book');
 assert.doesNotMatch(prompt.split('Subject:')[0],/hoop frame/);
 assert.match(prompt,/stands alone on a fully transparent background/);
});
