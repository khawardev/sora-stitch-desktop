import {test} from "node:test";
import assert from "node:assert/strict";
import {closestThreads,convertPixels,deltaE00,denoise,despeckle,flossCodes,groupKeyEntries,setStitchType,threadKey,validatePattern,nearestThread,usesPhotoSampling,colorDistance,DMC} from "../lib/pattern";
import {photoImportSettings} from "../lib/auto-refine";
import type {ConversionSettings,PixelBuffer} from "../lib/types";

const settings:ConversionSettings={width:12,colors:150,crop:false,removeBackground:false,coverage:.22,sampling:"photo",dithering:"none"};
function image(width:number,height:number,pixel:(x:number,y:number)=>number[]):PixelBuffer{
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set(pixel(x,y),(y*width+x)*4);
  return {width,height,data};
}

test("perceptual distance matches published CIEDE2000 reference pairs",()=>{
  const a:[number,number,number]=[50,0,-82.7485];
  assert.ok(Math.abs(deltaE00([50,2.6772,-79.7751],a)-2.0425)<.0001);
  assert.ok(Math.abs(deltaE00([50,3.1571,-77.2803],a)-2.8615)<.0001);
  assert.equal(deltaE00(a,a),0);
});

test("photo stitches represent every covered pixel rather than the first equally common shade",()=>{
  const source=image(24,24,(x,y)=>{
    const n=(y%2)*2+x%2;return [100+20*n,60+20*n,40+20*n,255];
  });
  const expected=nearestThread([130,90,70]).code;
  const pattern=convertPixels(source,settings);
  // Lanczos clamps at the image border, so the outer ring of squares may land on a neighbouring shade.
  assert.ok(pattern.cells.every((c,i)=>{const x=i%12,y=Math.floor(i/12);return x===0||y===0||x===11||y===11||pattern.palette[c].code===expected;}));
  const artwork=convertPixels(source,{...settings,sampling:"artwork"});
  assert.notEqual(artwork.palette[artwork.cells[0]].code,expected);
});

test("photo sampling ignores invisible RGB",()=>{
  const source=image(25,25,(x)=>x===2?[0,255,0,0]:x===0?[100,60,40,255]:[160,120,100,255]);
  const pattern=convertPixels(source,settings);
  // The resize and denoise work in premultiplied alpha: the transparent green column lends no colour.
  assert.ok(pattern.cells.every(c=>{const [r,g]=pattern.palette[c].rgb;return r>g;}));
  assert.equal(pattern.width,12);
});

test("limited palettes match original samples directly to the closest selected DMC thread",()=>{
  const source=image(12,12,(x,y)=>x<5?[180,25,35,255]:x<10?[30,80,160,255]:[80+y*10,100,100+y*8,255]);
  const pattern=convertPixels(source,{...settings,colors:2});
  for(let i=0;i<pattern.cells.length;i++){
    // Closest in the metric the converter matched with (OKLab by default).
    const rgb=Array.from(source.data.slice(i*4,i*4+3));
    const actual=colorDistance(rgb,pattern.palette[pattern.cells[i]].rgb);
    const minimum=Math.min(...pattern.palette.map(t=>colorDistance(rgb,t.rgb)));
    assert.ok(Math.abs(actual-minimum)<1e-10,`stitch ${i} must use its closest selected thread`);
  }
});

test("automatic sampling recognises tonal images while flat artwork retains solid threads",()=>{
  const photo=image(96,96,(x,y)=>[60+x,30+y,40+Math.floor((x+y)/2),255]);
  assert.equal(usesPhotoSampling(photo),true);
  const red=DMC.find(t=>t.code==="321")!,black=DMC.find(t=>t.code==="310")!;
  const flat=image(24,24,(x)=>[...(x<12?red:black).rgb,255]);
  assert.equal(usesPhotoSampling(flat),false);
  assert.equal(usesPhotoSampling(flat,"photo"),true);
  assert.equal(usesPhotoSampling(photo,"artwork"),false);
  assert.deepEqual(convertPixels(flat,{...settings,sampling:"auto",dithering:"auto"}),convertPixels(flat,{...settings,sampling:"artwork",dithering:"none"}));
  // Photos default to the tuned Floyd-Steinberg at 50%.
  assert.deepEqual(convertPixels(photo,{...settings,sampling:"photo",dithering:"auto"}),convertPixels(photo,{...settings,sampling:"photo",dithering:"floyd-steinberg",ditherStrength:.5}));
});

for(const dithering of ["none","floyd-steinberg","atkinson"] as const){
  test(`${dithering} preserves transparent gaps, exact thread colours and valid palette indices`,()=>{
    const red=DMC.find(t=>t.code==="321")!,blue=DMC.find(t=>t.code==="797")!;
    const source=image(24,24,(x)=>x>=8&&x<16?[0,255,0,0]:[...(x<8?red:blue).rgb,255]);
    const before=new Uint8ClampedArray(source.data);
    const pattern=convertPixels(source,{...settings,colors:2,dithering});
    for(let y=0;y<12;y++)for(let x=0;x<12;x++){
      const c=pattern.cells[y*12+x];
      if(x>=4&&x<8)assert.equal(c,-1);
      else assert.equal(pattern.palette[c].code,(x<4?red:blue).code);
    }
    assert.deepEqual(source.data,before);
    assert.ok(pattern.palette.every((_,i)=>pattern.cells.includes(i)));
  });
}

test("new photo imports retain their frame and start with enough stitches for detail",()=>{
  const photo=image(240,360,(x,y)=>[x%256,y%256,(x+y)%256,255]);
  const base={...settings,width:36,sampling:"auto" as const,removeBackground:true,crop:true,outlineBoost:6};
  const next=photoImportSettings(photo,base);
  assert.equal(next.width,200);assert.equal(next.removeBackground,false);
  assert.equal(next.crop,false);assert.equal(next.outlineBoost,0);
  const tall=photoImportSettings({...photo,width:120,height:600},{...base,sampling:"photo"});
  assert.equal(tall.width,120);
  assert.equal(photoImportSettings(photo,{...base,sampling:"artwork"}).width,36);
});

test("BT.709 gives green differences greater weight than red or blue",()=>{
  const black=[0,0,0];
  assert.ok(colorDistance(black,[0,100,0],"bt709")>colorDistance(black,[100,0,0],"bt709"));
  assert.ok(colorDistance(black,[100,0,0],"bt709")>colorDistance(black,[0,0,100],"bt709"));
  assert.equal(colorDistance(black,[255,255,255],"bt709"),100);
  assert.equal(colorDistance(black,[255,255,255],"rgb"),100);
});

for(const colorDistanceMethod of ["oklab","ciede2000","bt709","rgb"] as const){
  test(`${colorDistanceMethod} consistently matches source samples against the final palette`,()=>{
    const source=image(12,12,(x,y)=>[40+x*17,30+y*16,70+(x+y)*6,255]);
    const pattern=convertPixels(source,{...settings,colors:4,colorDistance:colorDistanceMethod}),sampled=denoise(source).data;
    for(let i=0;i<pattern.cells.length;i++){
      // 1:1 chart: each square samples the cleaned (denoised) photo pixel.
      const rgb=Array.from(sampled.slice(i*4,i*4+3));
      const d=colorDistance(rgb,pattern.palette[pattern.cells[i]].rgb,colorDistanceMethod);
      assert.ok(pattern.palette.every(t=>d<=colorDistance(rgb,t.rgb,colorDistanceMethod)+1e-10));
    }
  });
}

for(const dithering of ["jarvis","stucki","sierra"] as const){
  test(`${dithering} preserves exact colours and transparency in both colour spaces`,()=>{
    const red=DMC.find(t=>t.code==="321")!,blue=DMC.find(t=>t.code==="797")!;
    const source=image(24,24,x=>x>=8&&x<16?[0,0,0,0]:[...(x<8?red:blue).rgb,255]);
    for(const colorDistance of ["oklab","ciede2000","bt709"] as const){
      const pattern=convertPixels(source,{...settings,colors:2,dithering,colorDistance});
      for(let y=0;y<12;y++)for(let x=0;x<12;x++){
        const c=pattern.cells[y*12+x];
        if(x>=4&&x<8)assert.equal(c,-1);
        else assert.equal(pattern.palette[c].code,(x<4?red:blue).code);
      }
    }
  });
}

test("Stitches view keeps texture at overview zoom instead of becoming Blocks",async()=>{
  const {viewportRendering}=await import("../lib/render");
  assert.equal(viewportRendering(5.5,"stitches"),"overview");
  assert.equal(viewportRendering(3,"stitches"),"overview");
  assert.equal(viewportRendering(8,"stitches"),"detail");
  assert.equal(viewportRendering(5.5,"blocks"),"blocks");
  assert.equal(viewportRendering(1,"stitches"),"blocks");
  assert.equal(viewportRendering(8,"symbols"),"detail");
});

test("default matching keeps photo colours natural: royal blue stays blue, skin stays skin, near-black stays black",()=>{
  // CIEDE2000 sent this shirt blue to 32 Blueberry Dark (purple) and plain OKLab sent near-black to 3371 Black Brown.
  assert.match(nearestThread([0,48,176]).name,/Blue/);
  assert.doesNotMatch(nearestThread([0,48,176]).name,/Violet|Blueberry/);
  assert.equal(nearestThread([7,7,7]).code,"310");
  assert.ok(["20","3771","3341","402","3824"].includes(nearestThread([246,182,158]).code));
});

test("photo despeckle merges lone near-shade stitches but keeps contrasting details and lines",()=>{
  // 0/1 are near shades (ΔE < 16), 2 contrasts strongly.
  const labs=[[50,0,0],[55,0,0],[90,40,40]] as [number,number,number][];
  const grid=[0,0,0,0,0, 0,1,0,2,0, 0,0,0,0,0, 2,2,2,2,2];
  const out=despeckle(grid,5,4,labs);
  assert.equal(out[6],0,"lone near shade adopts its surroundings");
  assert.equal(out[8],2,"lone contrasting stitch (a highlight, a letter dot) stays");
  assert.deepEqual(out.slice(15),[2,2,2,2,2],"a one-stitch line stays");
});

test("blended shading uses one thread per stitch, matches a gradient better from a distance and needs no extra skeins",()=>{
  const W=60,H=40,ramp=image(W,H,(x)=>[40+Math.round(x*3),70+Math.round(x*2),140,255]);
  const base={...settings,width:30,height:20,colors:6,autoColors:false,sampling:"photo" as const,dithering:"none" as const};
  const plain=convertPixels(ramp,base),blended=convertPixels(ramp,{...base,blends:true});
  assert.ok(blended.palette.every(t=>!t.blend&&!t.code.includes("+")),"every key entry is a single DMC thread");
  // Seen from a distance: each column's stitches average together (in linear light, as the eye mixes them).
  const lin=(v:number)=>{v/=255;return v>0.04045?((v+0.055)/1.055)**2.4:v/12.92;},srgb=(v:number)=>255*(v>0.0031308?1.055*v**(1/2.4)-0.055:12.92*v);
  const err=(p:typeof plain)=>{let n=0;for(let x=0;x<p.width;x++){const m=[0,0,0];for(let y=0;y<p.height;y++)p.palette[p.cells[y*p.width+x]].rgb.forEach((v,c)=>m[c]+=lin(v)/p.height);n+=colorDistance([40+Math.round((x*2+.5)*3),70+Math.round((x*2+.5)*2),140],m.map(srgb));}return n;};
  assert.ok(err(blended)<err(plain),"blended shading matches the gradient better from a distance");
  assert.ok(flossCodes(blended).length<=6,"no threads beyond the chosen count");
});

test("2-thread blends come from two chosen threads, match a gradient better stitch by stitch and need no extra skeins",()=>{
  const W=60,H=20,ramp=image(W,H,(x)=>[40+Math.round(x*3),70+Math.round(x*2),140,255]);
  const base={...settings,width:30,colors:6,autoColors:false,sampling:"photo" as const,dithering:"none" as const,colorDistance:"bt709" as const};
  const plain=convertPixels(ramp,base),blended=convertPixels(ramp,{...base,blends:true,blendStrands:true});
  // The chosen colour distance is kept with 2-thread blends: another metric gives another chart.
  const oklab=convertPixels(ramp,{...base,colorDistance:"oklab" as const,blends:true,blendStrands:true});
  assert.notDeepEqual(oklab.cells,blended.cells,"colour distance still applies with 2-thread blends");
  const blends=blended.palette.filter(t=>t.blend);
  assert.ok(blends.length>0,"some blends");
  for(const t of blends){assert.equal(t.code,t.blend!.join("+"));for(const c of t.blend!)assert.ok(flossCodes(blended).includes(c));}
  const err=(p:typeof plain)=>p.cells.reduce((n,c,i)=>{const x=i%p.width;return n+colorDistance([40+Math.round((x*2+.5)*3),70+Math.round((x*2+.5)*2),140],p.palette[c].rgb);},0);
  assert.ok(err(blended)<err(plain),"blends match the gradient better");
  assert.ok(flossCodes(blended).every(c=>!c.includes("+"))&&flossCodes(blended).length<=6,"shopping list: real DMC codes, no extra skeins");
});

test("the selection can be worked in half stitches and back without losing a thread",()=>{
  const p={version:1 as const,title:"t",width:4,height:2,cells:[0,0,1,-1,0,1,1,0],palette:[DMC[0],DMC[1]],fabricCount:14,strands:2,notes:"",testStitched:false};
  const half=setStitchType(p,{x:0,y:0,w:2,h:2},true);
  assert.ok(half.palette[half.cells[0]].half&&half.palette[half.cells[5]].half,"selected stitches are half");
  assert.ok(!half.palette[half.cells[2]].half,"outside the selection stays full");
  assert.equal(half.cells[3],-1);
  const back=setStitchType(half,{x:0,y:0,w:4,h:2},false);
  assert.deepEqual(back.palette.map(t=>t.code).sort(),[DMC[0].code,DMC[1].code].sort());
  assert.ok(back.palette.every(t=>!t.half));
  assert.deepEqual(back.cells.map(c=>c<0?null:back.palette[c].code),p.cells.map(c=>c<0?null:p.palette[c].code));
  assert.throws(()=>validatePattern({...p,palette:[{...DMC[0],blend:["310"]},DMC[1]]}),/invalid thread/);
  assert.deepEqual(validatePattern(half).palette.filter(t=>t.half).length,2);
});

test("floss key groups blends by their shared thread, biggest group first, then single threads",()=>{
  const t=(code:string,count:number)=>({thread:{code,name:code,hex:"#000000",rgb:[0,0,0],...(code.includes("+")?{blend:code.split("+") as [string,string]}:{})},count});
  const out=groupKeyEntries([t("152+841",100),t("950",500),t("841+3779",300),t("451+758",400),t("841+758",50),t("224",20)],(a,b)=>b.count-a.count);
  assert.deepEqual(out.map(e=>e.thread.code),["841+3779","152+841","841+758","451+758","950","224"]);
  assert.deepEqual(out.slice(0,3).map(e=>e.lead),["841","841","841"]);
});

test("closest floss matches use CIEDE2000, the same list as Stitchfully's DMC chart",()=>{
  const of=(code:string)=>closestThreads(DMC.find(t=>t.code===code)!.rgb,5,code).map(t=>t.code);
  assert.deepEqual(of("3713"),["963","761","818","225","151"]);
  assert.deepEqual(of("347"),["22","349","350","3831","666"]);
});

test("neon lime past every floss stitches as a green, not yellow Lemon",()=>{
  assert.notEqual(nearestThread([173,255,31]).code,"307");
  assert.match(nearestThread([173,255,31]).name,/Chartreuse|Parrot|Green/);
});

test("colour richness: 0 keeps colours, higher deepens and saturates mid-tones, white holds",async()=>{
  const {enrichColour,rgbToLab}=await import("../lib/pattern");
  const pink=[240,170,160],chroma=(rgb:number[])=>{const l=rgbToLab(rgb);return Math.hypot(l[1],l[2]);};
  assert.deepEqual(enrichColour(pink,0),pink);
  const rich=enrichColour(pink,.75);
  assert.ok(chroma(rich)>chroma(pink)*1.2,"more saturated");
  assert.ok(rgbToLab(rich)[0]<rgbToLab(pink)[0],"deeper");
  assert.ok(rgbToLab(enrichColour([255,255,255],.75))[0]>97,"white stays white");
});
