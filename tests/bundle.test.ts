import test from 'node:test';
import assert from 'node:assert/strict';
import {bundleImagePrompt,layoutFor,nameRequest,normalizeShots,planRequest,validateBundleBrief} from '../lib/bundle-prompt';
import {parseImageSettings} from '../lib/image-model';

const designs=[{name:'Snowy Fox',text:'80 x 60 stitches'},{name:'Robin',text:''},{name:'Gingerbread',text:''}];
const shot={layout:'A flat lay of hoops.',arrangement:'One row of 3.',setting:'Linen.',props:'Pine cones.',lighting:'Soft daylight.',text:'none'};

test('bundle brief is validated and clamped',()=>{
 const brief=validateBundleBrief({designs,count:4,layouts:['hoops','nope','sampler'],headline:'  3 Patterns ',notes:''});
 assert.equal(brief.count,4);assert.deepEqual(brief.layouts,['sampler','hoops']);assert.equal(brief.headline,'3 Patterns');
 assert.deepEqual(validateBundleBrief({designs,count:1}).layouts,[]);
 assert.throws(()=>validateBundleBrief({designs:[designs[0]],count:2}),/2 to/);
 assert.throws(()=>validateBundleBrief({designs,count:9}),/1 to 8/);
});

test('plan request and image prompt name every design',()=>{
 const brief=validateBundleBrief({designs,count:2,layout:'auto',headline:''});
 const plan=planRequest(brief,2);
 assert.match(plan,/Images 2-3 are inspiration/);assert.match(plan,/1\. Snowy Fox \(pattern details: 80 x 60/);
 const prompt=bundleImagePrompt(brief,shot,0);
 for(const d of designs)assert.ok(prompt.includes(d.name));
 assert.match(prompt,/every one of the 3 designs exactly once/);
 assert.match(prompt,/TEXT: no words/);
 assert.match(bundleImagePrompt(brief,{...shot,text:'3 Winter Patterns'},1),/print exactly "3 Winter Patterns"/);
});

test('plan is padded to the requested count',()=>{
 assert.equal(normalizeShots({shots:[shot,shot]},5).length,5);
 assert.throws(()=>normalizeShots({shots:[]},2),/No usable/);
});

test('image settings only accept known models',()=>{
 assert.deepEqual(parseImageSettings({model:'gpt-image-1-mini',quality:'low'}),{model:'gpt-image-1-mini',quality:'low'});
 assert.deepEqual(parseImageSettings({model:'dall-e-9',quality:'ultra'}),{model:'',quality:'high'});
});

test('bundle name request lists the design titles',()=>{
 const text=nameRequest(validateBundleBrief({designs,count:1}));
 assert.match(text,/1\. Snowy Fox\n2\. Robin\n3\. Gingerbread/);
});

test('layouts rotate across images; auto uses the three favourite looks',()=>{
 const auto=validateBundleBrief({designs,count:4});
 assert.deepEqual([0,1,2,3].map(i=>layoutFor(auto,i).id),['sampler','hoops','minimal','sampler']);
 const chosen=validateBundleBrief({designs,count:3,layouts:['minimal']});
 assert.match(planRequest(chosen,0),/Image 3: Clean frame on patterned wall/);
 assert.doesNotMatch(planRequest(chosen,0),/Sampler/);
});
