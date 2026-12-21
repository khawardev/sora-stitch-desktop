import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeArtwork,convertWithinBudget,refinedSettings,stitchCount} from '../lib/auto-refine';
import {convertPixels} from '../lib/pattern';
import {DEFAULT_SETTINGS,type PixelBuffer} from '../lib/types';

// White canvas with `paint` deciding which pixels are dark red ink.
function canvas(width:number,height:number,paint:(x:number,y:number)=>boolean):PixelBuffer{
 const data=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4,ink=paint(x,y);data[i]=ink?170:255;data[i+1]=ink?20:255;data[i+2]=ink?40:255;data[i+3]=255;}
 return {width,height,data};
}
// Eight thin "letters": vertical strokes 6px wide with a crossbar, like block lettering.
const lettering=canvas(800,200,(x,y)=>y>40&&y<160&&x>20&&x<780&&((x%90)<6||((x%90)<50&&y>95&&y<101)));

test('thin-stroked lettering is detected and sized so strokes keep two or more stitches',()=>{
 const a=analyzeArtwork(lettering);
 assert.equal(a.text,true);
 assert.ok(a.strokeWidth>=5&&a.strokeWidth<=8,`stroke ${a.strokeWidth}`);
 const s=refinedSettings(a,{...DEFAULT_SETTINGS,removeBackground:true});
 assert.ok(s.width/(a.boundsWidth/a.strokeWidth)>=2,'each stroke spans at least two stitches');
 assert.equal(s.colors,1);assert.equal(s.autoColors,false);
});

test('a solid shape is not treated as text',()=>{
 const blob=canvas(400,400,(x,y)=>(x-200)**2+(y-200)**2<150**2);
 assert.equal(analyzeArtwork(blob).text,false);
});

test('refined charts stay within the stitch budget',async()=>{
 const blob=canvas(400,400,(x,y)=>(x-200)**2+(y-200)**2<180**2);
 const {pattern,settings}=await convertWithinBudget(blob,{...DEFAULT_SETTINGS,width:300,autoColors:true},'t',async(p,s,t)=>convertPixels(p,s,t),5000);
 assert.ok(stitchCount(pattern)<=5000,`${stitchCount(pattern)} stitches`);
 assert.ok(settings.width<300);
});


test('new patterns keep trimming and background removal off, including text refinement',()=>{
 assert.equal(DEFAULT_SETTINGS.crop,false);
 assert.equal(DEFAULT_SETTINGS.removeBackground,false);
 const settings=refinedSettings(analyzeArtwork(lettering),DEFAULT_SETTINGS);
 assert.equal(settings.crop,false);
 assert.equal(settings.removeBackground,false);
 const pattern=convertPixels(lettering,settings,'Retained background');
 assert.ok(pattern.palette.some(thread=>thread.rgb.every(channel=>channel>230)),'retained white background has its own thread colour');
 const enabled=refinedSettings(analyzeArtwork(lettering),{...DEFAULT_SETTINGS,crop:true,removeBackground:true});
 assert.equal(enabled.crop,true);
 assert.equal(enabled.removeBackground,true);
});
