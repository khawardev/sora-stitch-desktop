import type {Pattern} from "./types";
import {createPatternPdf} from "./pdf";
import {DEFAULT_PDF_SETTINGS} from "./pdf-settings";
import {renderPatternStitchCanvas} from "./stitch-texture";
import {VIDEO_DURATION_MS,bundleHoldMs,videoPages} from "./video-plan";
import {loadCanvasFonts} from "./canvas-fonts";
import {card,frame,label} from "./listing-graphics";
import {brand,themeFor} from "./brand";

function fit(ctx:CanvasRenderingContext2D,image:HTMLCanvasElement|HTMLImageElement,x:number,y:number,w:number,h:number){
  const scale=Math.min(w/image.width,h/image.height);
  ctx.drawImage(image,x+(w-image.width*scale)/2,y+(h-image.height*scale)/2,image.width*scale,image.height*scale);
}
// Cross stitch listings now use the stitch video (stitch-video.ts). This PDF scroll video is kept as a backup for them
// (createPatternVideo without `vertical`, createBundleVideo); the tapestry and filet pages still use it.
// The 1:1 video (1080×1080) in the listing infographic look: one wide card shows the finished design (slow push-in),
// then the PDF pages stacked below it, zoomed to the card's width, scroll past like someone reading: a smooth glide,
// a short pause at each page's top, the next glide. Shared with the Node video export.
// `logo` is kept for callers; the shop name is set in type like the infographics.
export const SQUARE_PAGE_W=920;
const SQ={x:60,y:240,w:960,h:740},SQ_GAP=40,PAUSE=200,HOLD=1000,END=600;
const glide=(x:number)=>-(Math.cos(Math.PI*x)-1)/2;
// Scroll offset in px at `ms` through cards of `heights` (design first): holds 1 s on the design, 0.6 s at the end.
export function squareScroll(heights:number[],ms:number){
  const tops:number[]=[];let y=0;for(const h of heights){tops.push(y);y+=h+SQ_GAP;}
  const stops=[0];
  for(let i=1;i<heights.length;i++)stops.push(tops[i]);
  const moves=stops.length-1,travel=Math.max(moves,VIDEO_DURATION_MS-HOLD-END-PAUSE*Math.max(0,moves-1));
  const dist=stops.slice(1).map((s,i)=>s-stops[i]),sum=dist.reduce((a,b)=>a+b,0)||1;
  let t=HOLD;
  for(let i=0;i<moves;i++){const d=travel*dist[i]/sum;if(ms<t+d)return stops[i]+dist[i]*glide(Math.max(0,ms-t)/d);t+=d+PAUSE;}
  return stops[moves];
}
// `designs`: how many the preview shows (a bundle's grid, see bundlePreview).
export function drawVideoFrame(ctx:CanvasRenderingContext2D,_logo:HTMLCanvasElement|HTMLImageElement,preview:HTMLCanvasElement,pages:(HTMLCanvasElement|HTMLImageElement)[],numbers:number[],totalPages:number,elapsed:number,shop=brand().name,designs=1){
  const ms=Math.max(0,elapsed-bundleHoldMs(designs));
  frame(ctx,1080,1080,"Pattern Preview",shop);
  const heights=[SQ.h,...pages.map(page=>page.height*SQUARE_PAGE_W/page.width+40)],offset=squareScroll(heights,ms);
  const tops:number[]=[];let y=0;for(const h of heights){tops.push(y);y+=h+SQ_GAP;}
  const current=tops.findLastIndex(top=>top<=offset+SQ.h/2);
  label(ctx,[current===0?designs>1?`All ${designs} designs`:"Finished design":`PDF page ${numbers[current-1]} of ${totalPages}`],540,210,22);
  ctx.save();ctx.beginPath();ctx.rect(SQ.x,SQ.y,SQ.w,SQ.h);ctx.clip();
  heights.forEach((h,i)=>{
    const top=SQ.y+tops[i]-offset;
    if(top>SQ.y+SQ.h||top+h<SQ.y)return;
    card(ctx,{x:SQ.x,y:top,w:SQ.w,h});
    if(i===0){const zoom=0.92+0.08*Math.min(1,ms/HOLD),w=(SQ.w-60)*zoom,hh=(SQ.h-60)*zoom;fit(ctx,preview,SQ.x+(SQ.w-w)/2,top+(SQ.h-hh)/2,w,hh);}
    else ctx.drawImage(pages[i-1],SQ.x+20,top+20,SQUARE_PAGE_W,h-40);
  });
  ctx.restore();
}
// Every design of a bundle in one grid, by default shaped like the square video's card.
export function bundlePreview(designs:(HTMLCanvasElement|HTMLImageElement)[],height=1360):HTMLCanvasElement{
  const canvas=document.createElement("canvas");canvas.width=1800;canvas.height=height;
  const ctx=canvas.getContext("2d")!,cols=Math.ceil(Math.sqrt(designs.length)),rows=Math.ceil(designs.length/cols),w=canvas.width/cols,h=canvas.height/rows;
  designs.forEach((image,i)=>{
    const row=Math.floor(i/cols),inRow=Math.min(cols,designs.length-row*cols);
    fit(ctx,image,(canvas.width-inRow*w)/2+(i%cols)*w+20,row*h+20,w-40,h-40);
  });
  return canvas;
}
// The 9:16 video (1080×1920, Reels/TikTok/Shorts): one tall card scrolls smoothly through the finished design (slow
// zoom) and then each PDF page, settling on every page before gliding to the next. Text stays out of the top and bottom
// 12% that the apps cover. Shared with the Node export.
export const VERTICAL_VIDEO_MS=12000;
export const VERTICAL_SLOT={width:920,height:1130};
const VIEW={x:60,y:410,w:960,h:1170},GAP=48,MOVE=750;
const ease=(x:number)=>x<0.5?4*x*x*x:1-(-2*x+2)**3/2;
// Scroll position in slots at `ms`: each slot holds, then eases to the next. The design holds 2 s, the last page 1.5 s.
export function verticalScroll(slots:number,ms:number){
  const middle=slots>2?(VERTICAL_VIDEO_MS-3500-(slots-1)*MOVE)/(slots-2):0;
  const holds=Array.from({length:slots},(_,i)=>i===0?2000:i===slots-1?Math.max(1500,VERTICAL_VIDEO_MS-2000-(slots-1)*MOVE-(slots-2)*middle):middle);
  let t=0;
  for(let i=0;i<slots-1;i++){
    t+=holds[i];
    if(ms<t)return i;
    if(ms<t+MOVE)return i+ease((ms-t)/MOVE);
    t+=MOVE;
  }
  return slots-1;
}
export function drawVerticalVideoFrame(ctx:CanvasRenderingContext2D,_logo:HTMLCanvasElement|HTMLImageElement,preview:HTMLCanvasElement,pages:(HTMLCanvasElement|HTMLImageElement)[],numbers:number[],totalPages:number,ms:number,shop=brand().name){
  // Heading, label, dots and shop name all sit between 12% and 88% of the height, clear of the apps' overlays.
  frame(ctx,1080,1920,"Pattern Preview",shop,330,1690);
  const slots=pages.length+1,pos=verticalScroll(slots,ms),current=Math.round(pos);
  label(ctx,[current===0?"Finished design":`PDF page ${numbers[current-1]} of ${totalPages}`],540,385,26);
  ctx.save();
  ctx.beginPath();ctx.rect(VIEW.x,VIEW.y,VIEW.w,VIEW.h);ctx.clip();
  for(let i=Math.max(0,Math.floor(pos)-1);i<=Math.min(slots-1,Math.ceil(pos)+1);i++){
    const y=VIEW.y+(i-pos)*(VIEW.h+GAP);
    card(ctx,{x:VIEW.x,y,w:VIEW.w,h:VIEW.h});
    if(i===0){
      // Slow push-in on the finished design while it holds.
      const zoom=0.92+0.08*Math.min(1,ms/2750),w=(VIEW.w-60)*zoom,h=(VIEW.h-60)*zoom;
      fit(ctx,preview,VIEW.x+(VIEW.w-w)/2,y+(VIEW.h-h)/2,w,h);
    } else fit(ctx,pages[i-1],VIEW.x+20,y+20,VIEW.w-40,VIEW.h-40);
  }
  ctx.restore();
  // Progress: one dot per card, the current one long.
  const dot=14,space=12,wide=48,width=(slots-1)*(dot+space)+wide;
  const look=themeFor(shop),rest=look.id==="fable"?"#cfd6e2":"#c9c9c4";
  let x=540-width/2;
  for(let i=0;i<slots;i++){const w=i===current?wide:dot;ctx.fillStyle=i===current?look.ink:rest;ctx.beginPath();ctx.roundRect(x,1610,w,dot,dot/2);ctx.fill();x+=w+space;}
}
// Renders `draw(elapsedMs)` on `canvas` for `duration` ms into a video: WebCodecs where available, else recorded live
// (MP4 where the browser can, else WebM).
// Browsers throttle hidden tabs' timers, so recording pauses while the tab is hidden and resumes when it is back.
export async function recordCanvas(canvas:HTMLCanvasElement,duration:number,draw:(elapsed:number)=>void,onProgress:(percent:number)=>void):Promise<{blob:Blob;extension:string}>{
  const encoded=await encodeCanvas(canvas,duration,draw,onProgress);
  if(encoded)return encoded;
  if(typeof MediaRecorder==="undefined" || !HTMLCanvasElement.prototype.captureStream) throw new Error("Video export needs a browser with canvas recording support. Try current Chrome or Safari.");
  const mime=["video/mp4;codecs=avc1.424028","video/mp4","video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
  if(!mime) throw new Error("This browser cannot encode video. Try current Chrome or Safari.");
  draw(0);
  const stream=canvas.captureStream(30);
  try{
    const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:6_000_000});
    const chunks:Blob[]=[];
    const blob=await new Promise<Blob>((resolve,reject)=>{
      let paused=0,hiddenAt=0;
      const cleanup=()=>{clearInterval(timer);document.removeEventListener("visibilitychange",hidden);};
      const hidden=()=>{
        if(document.hidden){if(recorder.state==="recording"){recorder.pause();hiddenAt=performance.now();}}
        else if(recorder.state==="paused"){paused+=performance.now()-hiddenAt;recorder.resume();}
      };
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recorder.onerror=()=>{cleanup();reject(new Error("Video recording failed. Please try another browser."));};
      recorder.onstop=()=>{cleanup();resolve(new Blob(chunks,{type:recorder.mimeType}));};
      document.addEventListener("visibilitychange",hidden);
      recorder.start(250);const start=performance.now();hidden();
      const timer=setInterval(()=>{if(recorder.state!=="recording")return;const elapsed=performance.now()-start-paused;draw(elapsed);onProgress(Math.min(100,Math.round(elapsed/duration*100)));if(elapsed>=duration){cleanup();recorder.stop();}},1000/30);
    });
    if(!blob.size)throw new Error("The video was empty. Please retry.");
    return {blob,extension:mime.startsWith("video/mp4")?"mp4":"webm"};
  }finally{stream.getTracks().forEach(track=>track.stop());}
}
// Encodes frame by frame with WebCodecs into an MP4: no timers, so it keeps going in a background tab and runs faster
// than real time. Returns null where the browser cannot encode H.264 (then recordCanvas records live).
async function encodeCanvas(canvas:HTMLCanvasElement,duration:number,draw:(elapsed:number)=>void,onProgress:(percent:number)=>void):Promise<{blob:Blob;extension:string}|null>{
  if(typeof VideoEncoder==="undefined")return null;
  const config:VideoEncoderConfig={codec:"avc1.640028",width:canvas.width,height:canvas.height,bitrate:6_000_000,framerate:30};
  if(!(await VideoEncoder.isConfigSupported(config).catch(()=>null))?.supported)return null;
  const {Muxer,ArrayBufferTarget}=await import("mp4-muxer");
  const muxer=new Muxer({target:new ArrayBufferTarget(),video:{codec:"avc",width:canvas.width,height:canvas.height},fastStart:"in-memory"});
  let failure:unknown=null;
  const encoder=new VideoEncoder({output:(chunk,meta)=>muxer.addVideoChunk(chunk,meta),error:e=>{failure=e;}});
  encoder.configure(config);
  const frames=Math.round(duration*30/1000),step=1e6/30;
  try{
    for(let i=0;i<=frames;i++){
      if(failure)throw failure;
      draw(i*1000/30);
      const frame=new VideoFrame(canvas,{timestamp:Math.round(i*step),duration:Math.round(step)});
      encoder.encode(frame,{keyFrame:i%60===0});frame.close();
      // Back-pressure; 'dequeue' is an event, not a timer, so hidden tabs don't slow it.
      while(encoder.encodeQueueSize>8)await new Promise(r=>encoder.addEventListener("dequeue",r,{once:true}));
      if(i%15===0)onProgress(Math.round(i/frames*100));
    }
    await encoder.flush();
    if(failure)throw failure;
  }catch(e){throw new Error(`Video encoding failed: ${e instanceof Error?e.message:String(e)}. Please retry.`);}
  finally{if(encoder.state!=="closed")encoder.close();}
  muxer.finalize();
  onProgress(100);
  return {blob:new Blob([muxer.target.buffer],{type:"video/mp4"}),extension:"mp4"};
}
export async function createPatternVideo(pattern:Pattern,onProgress:(message:string)=>void,vertical=false):Promise<{blob:Blob;extension:string}> {
  const doc=createPatternPdf(pattern,{...(pattern.pdfSettings??DEFAULT_PDF_SETTINGS),chartMode:"colour"});
  return createScrollVideo(new Uint8Array(doc.output("arraybuffer")),()=>renderPatternStitchCanvas(pattern,pattern.palette.map(t=>t.rgb as [number,number,number]),Math.min(24,1600/Math.max(pattern.width,pattern.height))),brand(pattern.pdfSettings).name,onProgress,vertical);
}
// The bundle's square video: all its designs, then the colour PDF of `sample`.
export async function createBundleVideo(designs:Pattern[],sample:Pattern,onProgress:(message:string)=>void):Promise<{blob:Blob;extension:string}> {
  const doc=createPatternPdf(sample,{...(sample.pdfSettings??DEFAULT_PDF_SETTINGS),chartMode:"colour"});
  return createScrollVideo(new Uint8Array(doc.output("arraybuffer")),()=>bundlePreview(designs.map(bundleTile)),brand(sample.pdfSettings).name,onProgress,false,designs.length);
}
export const bundleTile=(p:Pattern)=>renderPatternStitchCanvas(p,p.palette.map(t=>t.rgb as [number,number,number]),Math.min(24,800/Math.max(p.width,p.height)));
// The listing video for any product: the finished design card, then the PDF's pages scrolling past (also used by the
// tapestry crochet page with its pattern graph PDF).
export async function createScrollVideo(pdfBytes:Uint8Array,makePreview:()=>HTMLCanvasElement,shop:string,onProgress:(message:string)=>void,vertical=false,designs=1):Promise<{blob:Blob;extension:string}> {
  const size=vertical?{width:1080,height:1920}:{width:1080,height:1080},duration=vertical?VERTICAL_VIDEO_MS:VIDEO_DURATION_MS+bundleHoldMs(designs);
  if(typeof MediaRecorder==="undefined" || !HTMLCanvasElement.prototype.captureStream) throw new Error("Video export needs a browser with canvas recording support. Try current Chrome or Safari.");
  onProgress("Preparing PDF pages…");
  const pdfjs=await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc="/pdf.worker.min.mjs";
  const task=pdfjs.getDocument({data:pdfBytes});
  const pages:HTMLCanvasElement[]=[];
  try{
    const pdf=await task.promise;
    const numbers=videoPages(pdf.numPages);
    for(const number of numbers){
      onProgress(`Rendering PDF page ${number}…`);
      const page=await pdf.getPage(number),base=page.getViewport({scale:1}),viewport=page.getViewport({scale:vertical?Math.min(VERTICAL_SLOT.width/base.width,VERTICAL_SLOT.height/base.height):SQUARE_PAGE_W/base.width});
      const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await page.render({canvas,viewport}).promise;pages.push(canvas);page.cleanup();
    }
    await loadCanvasFonts();
    const preview=makePreview(),logo=new Image();logo.src="/sorastitch-logo.png";await logo.decode();
    const canvas=document.createElement("canvas");canvas.width=size.width;canvas.height=size.height;
    const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Video canvas unavailable.");
    const draw=(elapsed:number)=>{
      if(vertical)return drawVerticalVideoFrame(ctx,logo,preview,pages,numbers,pdf.numPages,elapsed,shop);
      drawVideoFrame(ctx,logo,preview,pages,numbers,pdf.numPages,elapsed,shop,designs);
    };
    return await recordCanvas(canvas,duration,draw,percent=>onProgress(`Recording ${vertical?"9:16":"square"} video… ${percent}%`));
  }finally{await task.destroy();pages.forEach(page=>{page.width=0;page.height=0;});}
}
