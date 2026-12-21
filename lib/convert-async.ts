import type {ConversionSettings,Pattern,PixelBuffer} from './types';
// One conversion runs at a time. A new request terminates a conversion still in flight (its result would be stale),
// so dragging a slider never piles up workers competing for the CPU. An idle worker is reused.
let worker:Worker|null=null;
let pending:{reject:(error:Error)=>void}|null=null;
export class ConversionCancelled extends Error {constructor(){super('Conversion replaced by a newer request.');this.name='ConversionCancelled';}}
export function convertAsync(pixels:PixelBuffer,settings:ConversionSettings,title:string,onProgress?:(stage:string)=>void):Promise<Pattern>{
 if(settings.engine==='stitchfully')return convertPipeline(pixels,settings,title,onProgress);
 if(pending&&worker){worker.terminate();worker=null;pending.reject(new ConversionCancelled());pending=null;}
 const current=worker??=new Worker(new URL('./conversion-worker.ts',import.meta.url));
 return new Promise((resolve,reject)=>{
  const job={reject};pending=job;
  const done=()=>{if(pending===job)pending=null;};
  current.onmessage=event=>{if(event.data.progress){if(pending===job)onProgress?.(event.data.progress);return;}done();if(event.data.error)reject(new Error(event.data.error));else resolve(event.data.pattern);};
  current.onerror=()=>{done();current.terminate();if(worker===current)worker=null;reject(new Error('Image conversion failed. Try a smaller image.'));};
  current.postMessage({pixels,settings,title});
 });
}
// The Stitchfully-style pipeline keeps one long-lived worker (never terminated) so its per-step caches survive between
// slider changes; the worker skips superseded requests itself. Each image buffer gets an id, so a new upload or crop
// (a new buffer) recomputes from step 1 and anything else reuses the cleaned image.
let pipeline:Worker|null=null,nextJob=0,nextSource=0;
const sources=new WeakMap<PixelBuffer,string>(),jobs=new Map<number,{resolve:(p:Pattern)=>void;reject:(e:Error)=>void;onProgress?:(stage:string)=>void}>();
function convertPipeline(pixels:PixelBuffer,settings:ConversionSettings,title:string,onProgress?:(stage:string)=>void):Promise<Pattern>{
 if(!pipeline){
  const w=pipeline=new Worker(new URL('./pipeline/worker.ts',import.meta.url),{type:'module'});
  w.onmessage=({data})=>{
   const job=jobs.get(data.id);if(!job)return;
   if(data.progress){job.onProgress?.(data.progress);return;}
   jobs.delete(data.id);
   if(data.cancelled)job.reject(new ConversionCancelled());else if(data.error)job.reject(new Error(data.error));else job.resolve(data.pattern);
  };
  w.onerror=()=>{if(pipeline===w)pipeline=null;w.terminate();for(const job of jobs.values())job.reject(new Error('Image conversion failed. Try a smaller image.'));jobs.clear();};
 }
 let source=sources.get(pixels);if(!source){source=String(++nextSource);sources.set(pixels,source);}
 const id=++nextJob;
 return new Promise((resolve,reject)=>{jobs.set(id,{resolve,reject,onProgress});pipeline!.postMessage({id,source,pixels,settings,title});});
}
