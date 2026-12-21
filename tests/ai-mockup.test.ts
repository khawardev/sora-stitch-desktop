import test from 'node:test';
import assert from 'node:assert/strict';
import {aiMockupPrompt,wallFramePrompt,listingFrameAspect,parseListingDisplay,parseScene,PRESENTATIONS,referenceFor,sceneRequest,SCENE_SCHEMA,validateAiMockupBrief,type AiMockupScene} from '../lib/ai-mockup-prompt';

const scene:AiMockupScene={rationale:'A cosy teacher gift.',presentation:'framed-tabletop',theme:'Teacher friends sharing coffee.',mood:'Warm and cheerful.',composition:'Straight on and close.',display:'A natural light oak frame.',fabric:'antique white Aida.',backdrop:'a soft sage wall.',surface:'a rustic oak desk.',props:'Stacked books, a red apple, pencils in a mug.',foreground:'Sprigs of rosemary and floss skeins.',lighting:'Morning window light from the left.'};

test('AI mockup prompt keeps the design exact and follows the scene brief',()=>{
 const prompt=aiMockupPrompt({title:'Teacher Coffee Club',width:80,height:64,threads:[]},scene);
 assert.match(prompt,/Teacher Coffee Club/);
 assert.match(prompt,/80 × 64 stitches/);
 assert.match(prompt,/do not add, remove, redraw/);
 assert.match(prompt,/Do not replace the subject/);
 assert.match(prompt,/complete, plump X/);
 assert.match(prompt,/fills 90-96% of the square image along its longer dimension, all four sides/);
 assert.doesNotMatch(prompt,/Image 3/);
 assert.match(aiMockupPrompt({title:'Bear',width:80,height:64,threads:[]},scene,true),/Image 3 is the original artwork/);
 assert.match(sceneRequest({title:'T',width:1,height:2,threads:[]},true),/original artwork/);
 for(const key of ['theme','mood','composition','display','fabric','backdrop','surface','props','foreground','lighting'] as const)assert.ok(prompt.includes(scene[key]),key);
 assert.match(prompt,/rustic wood frame/);assert.match(prompt,/creamy bokeh/);
 assert.match(sceneRequest({title:'T',width:1,height:2,threads:['Red #ff0000']}),/Red #ff0000/);
 assert.deepEqual([...SCENE_SCHEMA.required].sort(),Object.keys(scene).sort());
});

test('the art director picks a presentation and the photo prompt follows it',()=>{
 assert.deepEqual(SCENE_SCHEMA.properties.presentation,{type:'string',enum:Object.keys(PRESENTATIONS)});
 assert.equal(parseScene({...scene,presentation:'billboard'}).presentation,'hoop');
 assert.equal(referenceFor('framed-tabletop'),'frame');assert.equal(referenceFor('hoop'),'hoop');
 const brief={title:'Daisies',width:60,height:70,threads:[]};
 const hoop=aiMockupPrompt(brief,{...scene,presentation:'hoop'},true);
 assert.match(hoop,/Image 1 is only a rough reference .* in a hoop/);assert.match(hoop,/Image 3 is the original artwork/);
 assert.match(hoop,/drum-tight in the hoop/);assert.doesNotMatch(hoop,/rustic wood frame/);
 // A request without a layout reference makes the chart image 1.
 assert.match(aiMockupPrompt(brief,scene,false,null),/Image 1 is the exact chart/);
 assert.match(sceneRequest({title:'Birds',width:120,height:30,threads:[]}),/\(wide\)/);
});

test('AI mockup requests are validated',()=>{
 assert.deepEqual(validateAiMockupBrief({title:' Cat ',width:40,height:30,threads:[]}),{title:'Cat',width:40,height:30,threads:[]});
 assert.throws(()=>validateAiMockupBrief({title:'',width:40,height:30,threads:[]}));
 assert.throws(()=>validateAiMockupBrief({title:'Cat',width:0,height:30,threads:[]}));
 assert.throws(()=>validateAiMockupBrief({title:'Cat',width:40,height:30,threads:[5]}));
});

test('bundle photos lay the designs out in a near-square grid and keep each one in its cell',async()=>{
 const {bundleGrid,aiBundlePrompt}=await import('../lib/ai-mockup-prompt');
 assert.deepEqual(bundleGrid(16),{columns:4,rows:4});
 assert.deepEqual(bundleGrid(9),{columns:3,rows:3});
 assert.deepEqual(bundleGrid(6),{columns:3,rows:2});
 assert.deepEqual(bundleGrid(12),{columns:4,rows:3});
 const prompt=aiBundlePrompt({title:'Thanksgiving minis',width:40,height:40,threads:[]},scene,12);
 assert.match(prompt,/12 small round wooden embroidery hoops/);assert.match(prompt,/3 rows × 4 columns/);assert.match(prompt,/same grid cell of image 2/);
});


test('requested displays override automatic scene selection and preserve frame proportions',()=>{
 assert.equal(parseListingDisplay(undefined),'auto');
 assert.equal(parseListingDisplay('square-frame'),'square-frame');
 assert.throws(()=>parseListingDisplay('wall poster'),/available listing frame/);
 assert.equal(parseScene({...scene,presentation:'hoop'},'square-frame').presentation,'framed-tabletop');
 assert.equal(parseScene({...scene,presentation:'hoop'},'rectangle-frame').presentation,'framed-tabletop');
 assert.equal(parseScene(scene,'hoop').presentation,'hoop');
 assert.equal(listingFrameAspect({width:80,height:80},'square-frame'),1);
 assert.equal(listingFrameAspect({width:80,height:80},'rectangle-frame'),.8);
 assert.equal(listingFrameAspect({width:120,height:80},'rectangle-frame'),1.5);
 assert.equal(listingFrameAspect({width:80,height:120},'rectangle-frame'),2/3);
 assert.equal(listingFrameAspect({width:80,height:80}),1);
 assert.equal(listingFrameAspect({width:300,height:20}),1.5);
 const brief={title:'Botanical',width:80,height:120,threads:[]};
 const request=sceneRequest(brief,true,'rectangle-frame',true);
 assert.match(request,/Use the framed-tabletop presentation/);
 assert.match(request,/portrait rectangular/);
 assert.match(request,/photography style guide only/);
 const prompt=aiMockupPrompt(brief,scene,true,'frame','square-frame',true);
 assert.match(prompt,/square wood frame/);
 assert.match(prompt,/sole source for the stitching/);
 assert.match(prompt,/never a collage or a copy/);
 assert.match(prompt,/90-96%/);
 assert.match(prompt,/75-88%/);
 assert.match(prompt,/without cropping, stretching or rearranging/);
 assert.match(prompt,/entire stitched piece and all frame edges tack-sharp/);
 assert.match(prompt,/Never cover the stitching or move the camera back to fit a prop/);
});

test('the main listing photo is a straight-on light oak frame on a plain wall that keeps the design exact',()=>{
 const prompt=wallFramePrompt({title:'Baby Dino',width:70,height:84,threads:[]},true,true,'auto');
 for(const part of [/light natural oak/,/straight-on front view/i,/exactly one frame/,/80-88%/,/countable/,/no props/i,/80 × 84|70 × 84/,/Image 2 is the exact chart/,/Image 3 is the original artwork/,/portrait frame/]) assert.match(prompt,part);
 assert.doesNotMatch(prompt,/tabletop|vignette/);
 assert.match(wallFramePrompt({title:'Sq',width:60,height:60,threads:[]},false,false,'square-frame'),/Image 1 is the exact chart[\s\S]*square frame/);
});

test('agent photos plan their own scene and the detail shot keeps the design exact', async () => {
  const { genericScene, detailPrompt } = await import('../lib/ai-mockup-prompt');
  assert.equal(genericScene({ width: 40, height: 40 }, 'ornament').presentation, 'hoop');
  assert.equal(genericScene({ width: 120, height: 60 }, 'scene').presentation, 'framed-tabletop');
  const prompt = aiMockupPrompt({ title: 'Fox', width: 40, height: 40, threads: [] }, genericScene({ width: 40, height: 40 }, 'scene'), false, 'hoop', 'scene');
  assert.match(prompt, /Read the design's subject/);
  assert.match(detailPrompt({ title: 'Fox', width: 40, height: 40, threads: [] }), /DESIGN FIDELITY[\s\S]*40 × 40 stitches/);
});

test('in-use displays: scene lets the art director choose, ornament hangs a hoop on a tree', () => {
  assert.equal(parseScene({ presentation: 'framed-tabletop' }, 'scene').presentation, 'framed-tabletop');
  assert.equal(parseScene({ presentation: 'framed-tabletop' }, 'ornament').presentation, 'hoop');
  const prompt = aiMockupPrompt({ title: 'Robin', width: 40, height: 40, threads: [] }, { ...scene, presentation: 'hoop' }, false, 'hoop', 'ornament');
  assert.match(prompt, /ornament on a softly lit Christmas tree/);
  assert.match(sceneRequest({ title: 'Robin', width: 40, height: 40, threads: [] }, false, 'ornament'), /ORNAMENT SCENE/);
});
