import {backstitchBounds,strokeBackstitch} from "./backstitch";
import {chartHex,chartRgb,createTintedStitchCanvas,getStitchStyle,PHOTO_STITCH_MAX} from "./stitch-texture";
import type {Pattern} from "./types";
import {symbolText} from "./pdf-symbols";
export type ViewMode="stitches"|"blocks"|"symbols";
// Editor background behind the chart. A white thread disappears on white paper, so the chart can also be shown on
// grey or black; symbols, grid lines, fabric holes and the selection outline switch colour to stay readable.
export type CanvasBackground="white"|"grey"|"black";
type Surface={paper:string;ink:string;minor:string;major:string;hole:string;focus:string};
export const CANVAS_SURFACES:Record<CanvasBackground,Surface>={
  white:{paper:"#ffffff",ink:"#1f2723",minor:"#dcded5",major:"#acaea4",hole:"#ffffff",focus:"#345d4e"},
  grey:{paper:"#8e918c",ink:"#111411",minor:"rgba(255,255,255,.22)",major:"rgba(255,255,255,.5)",hole:"#a7aaa5",focus:"#ffffff"},
  black:{paper:"#151715",ink:"#eef1ea",minor:"rgba(255,255,255,.14)",major:"rgba(255,255,255,.34)",hole:"#2a2d2a",focus:"#ffd166"},
};
const tileCache=new Map<string,HTMLCanvasElement>();
function tile(rgb:number[],resolution:number,half=false){const style=getStitchStyle();if(style==="solid")resolution=Math.max(resolution,PHOTO_STITCH_MAX+1);const key=`${rgb.join(",")}:${resolution}:${half}:${style}`;let result=tileCache.get(key);if(!result){result=createTintedStitchCanvas(rgb, resolution, half, true, style);if(tileCache.size>256)tileCache.clear();tileCache.set(key,result);}return result;}
// Largest canvas backing scale up to the screen's density that keeps every stitch cell on whole device pixels,
// so stitch edges and grid lines stay sharp instead of being resampled by the browser.
export function crispPixelRatio(cell:number,width:number,height:number,devicePixelRatio:number,pixelBudget:number){
  const limit=Math.min(devicePixelRatio,16384/width,16384/height,Math.sqrt(pixelBudget/(width*height)));
  return Math.max(1,Math.floor(cell*limit+1e-6))/cell;
}
export function drawPattern(ctx:CanvasRenderingContext2D,p:Pattern,cell:number,mode:ViewMode,grid:boolean,fabric="#ffffff",focus?:number,pixelRatio=1) {
  const pad=28,w=p.width*cell,h=p.height*cell;
  ctx.clearRect(0,0,w+pad*2,h+pad*2);
  ctx.fillStyle=fabric;ctx.fillRect(pad,pad,w,h);
  const snap=(v:number)=>Math.round(v*pixelRatio)/pixelRatio;
  const line=(width:number)=>{const device=Math.max(1,Math.round(width*pixelRatio));ctx.lineWidth=device/pixelRatio;return device%2?.5/pixelRatio:0;};
  const resolution=Math.min(256,Math.max(24,Math.round(cell*pixelRatio)));
  const tiles=mode==="stitches"?p.palette.map(thread=>tile(thread.rgb,resolution,thread.half)):[];
  ctx.imageSmoothingEnabled=true;
  ctx.imageSmoothingQuality="high";
  p.cells.forEach((c,i)=>{
    if(c<0)return;const col=i%p.width,row=Math.floor(i/p.width),t=p.palette[c];
    const x=snap(pad+col*cell),y=snap(pad+row*cell),cw=snap(pad+(col+1)*cell)-x,ch=snap(pad+(row+1)*cell)-y;
    if(mode==="stitches"){
      ctx.drawImage(tiles[c],x,y,cw,ch);
    } else if(mode==="blocks"){ctx.fillStyle=chartHex(t);ctx.fillRect(x,y,cw,ch);}else{
      ctx.fillStyle="#fff";ctx.fillRect(x,y,cw,ch);ctx.fillStyle="#1f2723";const sym=symbolText(c);ctx.font=`${Math.max(5,cell*(sym.length>1?.5:.7))}px "Manrope", sans-serif`;ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(sym,x+cell/2,y+cell/2);
    }
  });
  if(mode==="stitches"){
    const pr=Math.max(1,cell*0.065),pDot=Math.max(0.6,cell*0.038);
    for(let y=0;y<=p.height;y++)for(let x=0;x<=p.width;x++){
      const cx=pad+x*cell,cy=pad+y*cell;
      ctx.fillStyle="rgba(30,20,15,0.20)";ctx.beginPath();ctx.arc(cx,cy,pr,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#ffffff";ctx.beginPath();ctx.arc(cx,cy,pDot,0,Math.PI*2);ctx.fill();
    }
  }
  if(grid){ctx.lineCap="butt";const top=snap(pad),left=snap(pad),bottom=snap(pad+h),right=snap(pad+w);for(let x=0;x<=p.width;x++){ctx.strokeStyle=x%10===0?"#acaea4":"#dcded5";const at=snap(pad+x*cell)+line(x%10===0?1:.5);ctx.beginPath();ctx.moveTo(at,top);ctx.lineTo(at,bottom);ctx.stroke();}for(let y=0;y<=p.height;y++){ctx.strokeStyle=y%10===0?"#acaea4":"#dcded5";const at=snap(pad+y*cell)+line(y%10===0?1:.5);ctx.beginPath();ctx.moveTo(left,at);ctx.lineTo(right,at);ctx.stroke();}}
  strokeBackstitch(ctx,p.backstitch,cell,pad,pad);
  ctx.font='10px "Manrope", sans-serif';ctx.fillStyle="#687166";ctx.textAlign="center";ctx.textBaseline="middle";
  for(let x=0;x<p.width;x++)if(x===0||(x+1)%10===0)ctx.fillText(String(x+1),pad+(x+.5)*cell,14);
  for(let y=0;y<p.height;y++)if(y===0||(y+1)%10===0)ctx.fillText(String(y+1),14,pad+(y+.5)*cell);
  ctx.fillStyle="#345d4e";ctx.fillRect(pad+w/2-1,20,2,6);ctx.fillRect(20,pad+h/2-1,6,2);
  if(focus!==undefined){ctx.strokeStyle="#345d4e";ctx.lineWidth=2;ctx.strokeRect(pad+(focus%p.width)*cell+1,pad+Math.floor(focus/p.width)*cell+1,cell-2,cell-2);}
}
// Saved preview: just the stitched design, cropped to its stitches on a transparent background, with no rulers,
// centre marks or empty fabric.
export function previewPng(p:Pattern):string {
  let left=p.width,top=p.height,right=-1,bottom=-1;
  p.cells.forEach((c,i)=>{if(c<0)return;const x=i%p.width,y=Math.floor(i/p.width);left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);});
  const lines=backstitchBounds(p.backstitch);if(lines){left=Math.min(left,lines.left);top=Math.min(top,lines.top);right=Math.max(right,lines.right);bottom=Math.max(bottom,lines.bottom);}
  if(right<0)throw new Error("Add some stitches before saving a preview.");
  const cell=Math.max(8,Math.min(28,Math.floor(2400/Math.max(right-left+1,bottom-top+1))));
  const canvas=document.createElement("canvas");canvas.width=(right-left+1)*cell;canvas.height=(bottom-top+1)*cell;
  const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Image export isn't supported by this browser.");
  const tiles=p.palette.map(thread=>tile(thread.rgb,cell,thread.half));
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){const c=p.cells[y*p.width+x];if(c>=0)ctx.drawImage(tiles[c],(x-left)*cell,(y-top)*cell,cell,cell);}
  // Soft dimples where stitches share a hole, drawn only over thread so empty areas stay transparent.
  ctx.globalCompositeOperation="source-atop";
  // One repeating cell with a quarter dimple in each corner, rather than one path with an arc per hole, which Skia
  // (Chrome, and Node for the MCP) takes many seconds to fill on large charts.
  const radius=Math.max(1,cell*.065),dimple=document.createElement("canvas");dimple.width=dimple.height=cell;
  const d=dimple.getContext("2d");if(!d)throw new Error("Image export isn't supported by this browser.");
  d.fillStyle="rgba(30,20,15,0.25)";d.beginPath();for(const [x,y] of [[0,0],[cell,0],[0,cell],[cell,cell]]){d.moveTo(x+radius,y);d.arc(x,y,radius,0,Math.PI*2);}d.fill();
  ctx.fillStyle=ctx.createPattern(dimple,"repeat")!;ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.globalCompositeOperation="source-over";strokeBackstitch(ctx,p.backstitch,cell,-left*cell,-top*cell);
  return canvas.toDataURL("image/png");
}

// Editor view: x/y is the grid's top-left corner in CSS pixels of the visible canvas.
export type Viewport={cell:number;x:number;y:number;width:number;height:number};
// One pixel per stitch, used to draw zoomed-out charts with a single drawImage instead of one call per stitch.
export function createBlockImage(p:Pattern,cells:ArrayLike<number>=p.cells):HTMLCanvasElement{
  const canvas=document.createElement("canvas");canvas.width=p.width;canvas.height=p.height;
  const ctx=canvas.getContext("2d");if(!ctx)return canvas;
  const image=ctx.createImageData(p.width,p.height),data=image.data;
  for(let i=0;i<cells.length;i++){const c=cells[i];if(c<0)continue;const rgb=chartRgb(p.palette[c]);data[i*4]=rgb[0];data[i*4+1]=rgb[1];data[i*4+2]=rgb[2];data[i*4+3]=255;}
  ctx.putImageData(image,0,0);return canvas;
}
// Cache a small textured chart for overview zooms. It keeps crosses visible with
// one drawImage per frame instead of drawing tens of thousands of tiles while panning.
const overviewCache=new WeakMap<HTMLCanvasElement,{palette:Pattern["palette"];cells:ArrayLike<number>;canvas:HTMLCanvasElement;scale:number}>();
function stitchOverview(block:HTMLCanvasElement,p:Pattern,cells:ArrayLike<number>){
  const cached=overviewCache.get(block);
  if(cached&&cached.palette===p.palette&&cached.cells===cells)return cached;
  const scale=Math.min(6,Math.max(2,Math.floor(2400/Math.max(p.width,p.height))));
  const canvas=document.createElement("canvas");canvas.width=p.width*scale;canvas.height=p.height*scale;
  const ctx=canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
  const tiles=p.palette.map(t=>tile(t.rgb,24,t.half));
  for(let i=0;i<cells.length;i++)if(cells[i]>=0)ctx.drawImage(tiles[cells[i]],(i%p.width)*scale,Math.floor(i/p.width)*scale,scale,scale);
  const entry={palette:p.palette,cells,canvas,scale};overviewCache.set(block,entry);return entry;
}
export function viewportRendering(deviceCell:number,mode:ViewMode):"blocks"|"overview"|"detail"{
  if(mode==="blocks"||deviceCell<2)return "blocks";
  if(mode==="stitches"&&deviceCell<7)return "overview";
  return deviceCell>=7?"detail":"blocks";
}
export function paintBlockCell(block:HTMLCanvasElement,p:Pattern,index:number,c:number){
  overviewCache.delete(block);
  const ctx=block.getContext("2d");if(!ctx)return;const x=index%p.width,y=Math.floor(index/p.width);
  if(c<0)ctx.clearRect(x,y,1,1);else{ctx.fillStyle=chartHex(p.palette[c]);ctx.fillRect(x,y,1,1);}
}
// Draws only the stitches inside the visible canvas, so cost follows the screen size rather than the chart size.
// The square of cells a brush of `size` covers around `index`, clipped to the chart.
export function brushArea(p:Pattern,index:number,size:number){
  const o=Math.floor((size-1)/2),col=index%p.width,row=Math.floor(index/p.width);
  return {x0:Math.max(0,col-o),y0:Math.max(0,row-o),x1:Math.min(p.width-1,col-o+size-1),y1:Math.min(p.height-1,row-o+size-1)};
}
export function drawViewport(ctx:CanvasRenderingContext2D,p:Pattern,cells:ArrayLike<number>,view:Viewport,mode:ViewMode,grid:boolean,dpr:number,block:HTMLCanvasElement,highlight?:number|null,background:CanvasBackground="white",brush=1){
  const {cell,width,height}=view,pad=28,surface=CANVAS_SURFACES[background];
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle="#eef0e9";ctx.fillRect(0,0,width,height);
  const snap=(v:number)=>Math.round(v*dpr)/dpr;
  const ox=snap(view.x),oy=snap(view.y),gw=p.width*cell,gh=p.height*cell;
  const X=(col:number)=>snap(ox+col*cell),Y=(row:number)=>snap(oy+row*cell);
  // Paper with a soft two-step shadow; far cheaper per frame than shadowBlur.
  ctx.fillStyle="rgba(30,40,30,.05)";ctx.fillRect(ox-pad-2,oy-pad+2,gw+pad*2+4,gh+pad*2+6);
  ctx.fillStyle="rgba(30,40,30,.05)";ctx.fillRect(ox-pad-1,oy-pad+1,gw+pad*2+2,gh+pad*2+3);
  ctx.fillStyle="#ffffff";ctx.fillRect(ox-pad,oy-pad,gw+pad*2,gh+pad*2);
  // The chart area itself takes the chosen background; the margin with the rulers stays white paper.
  if(background!=="white"){ctx.fillStyle=surface.paper;ctx.fillRect(ox,oy,gw,gh);}
  const c0=Math.max(0,Math.floor(-ox/cell)),c1=Math.min(p.width,Math.ceil((width-ox)/cell));
  const r0=Math.max(0,Math.floor(-oy/cell)),r1=Math.min(p.height,Math.ceil((height-oy)/cell));
  const device=cell*dpr,rendering=viewportRendering(device,mode);
  if(c1>c0&&r1>r0){
    if(rendering==="blocks"){
      ctx.imageSmoothingEnabled=false;
      ctx.drawImage(block,c0,r0,c1-c0,r1-r0,X(c0),Y(r0),X(c1)-X(c0),Y(r1)-Y(r0));
    }else if(rendering==="overview"){
      const overview=stitchOverview(block,p,cells),s=overview.scale;
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
      ctx.drawImage(overview.canvas,c0*s,r0*s,(c1-c0)*s,(r1-r0)*s,X(c0),Y(r0),X(c1)-X(c0),Y(r1)-Y(r0));
    }else{
      const xs=new Float64Array(c1-c0+1);for(let c=c0;c<=c1;c++)xs[c-c0]=X(c);
      const tiles=mode==="stitches"?p.palette.map(thread=>tile(thread.rgb,Math.min(256,Math.max(24,Math.round(device))),thread.half)):[];
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
      if(mode==="symbols"){ctx.textAlign="center";ctx.textBaseline="middle";}
      let font=-1;
      for(let row=r0;row<r1;row++){
        const y=Y(row),h=Y(row+1)-y,base=row*p.width;
        for(let col=c0;col<c1;col++){
          const c=cells[base+col];if(c<0)continue;
          const x=xs[col-c0],w=xs[col-c0+1]-x;
          if(mode==="stitches")ctx.drawImage(tiles[c],x,y,w,h);
          else{
            const sym=symbolText(c),size=Math.max(5,cell*(sym.length>1?.5:.7));
            if(size!==font){ctx.font=`${size}px "Manrope", sans-serif`;font=size;}
            ctx.fillStyle=surface.ink;ctx.fillText(sym,x+cell/2,y+cell/2);
          }
        }
      }
      if(mode==="stitches"&&device>=9){
        // Fabric holes at every grid corner, batched into two fills: a soft dimple everywhere, and the open hole only
        // where no stitch touches the corner (thread covers it otherwise; classic and gap stitches leave it open).
        const outer=Math.max(1,cell*.065),inner=Math.max(.6,cell*.038);
        const classic=getStitchStyle()!=="solid",covered=(col:number,row:number)=>{if(classic)return false;for(const [x,y] of [[col-1,row-1],[col,row-1],[col-1,row],[col,row]])if(x>=0&&y>=0&&x<p.width&&y<p.height&&cells[y*p.width+x]>=0)return true;return false;};
        for(const [radius,fill] of [[outer,"rgba(30,20,15,0.20)"],[inner,surface.hole]] as const){
          ctx.beginPath();
          for(let row=r0;row<=r1;row++){const y=oy+row*cell;for(let col=c0;col<=c1;col++){if(radius===inner&&covered(col,row))continue;const x=ox+col*cell;ctx.moveTo(x+radius,y);ctx.arc(x,y,radius,0,Math.PI*2);}}
          ctx.fillStyle=fill;ctx.fill();
        }
      }
    }
    if(grid&&device>=4){
      const line=(w:number)=>{const d=Math.max(1,Math.round(w*dpr));ctx.lineWidth=d/dpr;return d%2?.5/dpr:0;};
      const top=Y(r0),bottom=Y(r1),left=X(c0),right=X(c1);
      for(const major of [false,true]){
        const off=line(major?1:.5);ctx.beginPath();
        for(let col=c0;col<=c1;col++)if((col%10===0)===major){const at=X(col)+off;ctx.moveTo(at,top);ctx.lineTo(at,bottom);}
        for(let row=r0;row<=r1;row++)if((row%10===0)===major){const at=Y(row)+off;ctx.moveTo(left,at);ctx.lineTo(right,at);}
        ctx.strokeStyle=major?surface.major:surface.minor;ctx.stroke();
      }
    }
  }
  strokeBackstitch(ctx,p.backstitch,cell,ox,oy);
  // Rulers: every 10th stitch, thinned out when zoomed far out so numbers never overlap.
  const every=cell*10>=26?10:cell*50>=26?50:100;
  ctx.font='10px "Manrope", sans-serif';ctx.fillStyle="#687166";ctx.textAlign="center";ctx.textBaseline="middle";
  for(let col=c0;col<c1;col++)if(col===0||(col+1)%every===0)ctx.fillText(String(col+1),ox+(col+.5)*cell,oy-14);
  for(let row=r0;row<r1;row++)if(row===0||(row+1)%every===0)ctx.fillText(String(row+1),ox-14,oy+(row+.5)*cell);
  ctx.fillStyle="#345d4e";ctx.fillRect(ox+gw/2-1,oy-8,2,6);ctx.fillRect(ox-8,oy+gh/2-1,6,2);
  if(highlight!=null&&highlight>=0){
    ctx.strokeStyle=surface.focus;ctx.lineWidth=Math.max(1.5,Math.min(2.5,cell/6));
    const {x0,y0,x1,y1}=brushArea(p,highlight,brush);ctx.strokeRect(X(x0)+.5,Y(y0)+.5,Math.max(1,(x1-x0+1)*cell-1),Math.max(1,(y1-y0+1)*cell-1));
  }
}
