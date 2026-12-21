import {validatePdfSettings} from "./pdf-settings";
import {backstitchBounds,holeSteps,shiftBackstitch} from "./backstitch";
import rawPalette from "./dmc.json";
import resize from "pica/lib/mm_resize/resize.js";
import { colorHistogram, ditherOnto, ditheredCatalogPalette, selectPalette, weightedKMeans } from "./quantize";
import { SYMBOLS, MAX_WIDTH, MAX_HEIGHT, type Pattern, type Thread, type PixelBuffer, type ConversionSettings, type ColorDistance } from "./types";

export const DMC: Thread[] = rawPalette;
export type Lab = [number, number, number];
// sRGB (IEC 61966-2-1) → CIE Lab with the D65 reference white, for image and thread colours alike, so no chromatic
// adaptation is needed between them. Full-precision matrix so sRGB white lands on L=100, a=b=0.
export function rgbToLab(rgb: number[]): Lab {
  const [r,g,b]=rgb.map(v=>{v/=255;return v>0.04045?((v+0.055)/1.055)**2.4:v/12.92;});
  const f=(v:number)=>v>216/24389?Math.cbrt(v):(24389/27*v+16)/116;
  const x=f((r*.4124564+g*.3575761+b*.1804375)/.95047), y=f(r*.2126729+g*.7151522+b*.072175), z=f((r*.0193339+g*.119192+b*.9503041)/1.08883);
  return [116*y-16,500*(x-y),200*(y-z)];
}
// CIEDE2000 (ΔE00) — perceptually uniform; far more accurate than CIE76 for skin, green and blue hues.
export function deltaE00(a: Lab, b: Lab): number {
  const deg = Math.PI / 180;
  const [L1, a1, b1] = a, [L2, a2, b2] = b;
  const C1 = Math.sqrt(a1 * a1 + b1 * b1), C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const Cb = (C1 + C2) / 2;
  const Cb7 = Cb ** 7, G = 0.5 * (1 - Math.sqrt(Cb7 / (Cb7 + 25 ** 7)));
  const a1p = a1 * (1 + G), a2p = a2 * (1 + G);
  const C1p = Math.sqrt(a1p * a1p + b1 * b1), C2p = Math.sqrt(a2p * a2p + b2 * b2);
  const h1p = (Math.atan2(b1, a1p) * 180 / Math.PI + 360) % 360;
  const h2p = (Math.atan2(b2, a2p) * 180 / Math.PI + 360) % 360;
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = h2p - h1p;
  if (C1p * C2p === 0) dhp = 0;
  else if (Math.abs(dhp) <= 180) { /* ok */ }
  else if (dhp > 180) dhp -= 360;
  else dhp += 360;
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp / 2 * deg);
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let Hbp = (h1p + h2p) / 2;
  if (C1p * C2p === 0) Hbp = h1p + h2p;
  else if (Math.abs(h1p - h2p) > 180) Hbp += Hbp < 180 ? 180 : -180;
  const T = 1 - 0.17 * Math.cos((Hbp - 30) * deg) + 0.24 * Math.cos(2 * Hbp * deg) + 0.32 * Math.cos((3 * Hbp + 6) * deg) - 0.20 * Math.cos((4 * Hbp - 63) * deg);
  const SL = 1 + 0.015 * (Lbp - 50) ** 2 / Math.sqrt(20 + (Lbp - 50) ** 2);
  const SC = 1 + 0.045 * Cbp, SH = 1 + 0.015 * Cbp * T;
  const Cbp7 = Cbp ** 7, RC = 2 * Math.sqrt(Cbp7 / (Cbp7 + 25 ** 7));
  const dTheta = 30 * Math.exp(-(((Hbp - 275) / 25) ** 2));
  const RT = -Math.sin(2 * dTheta * deg) * RC;
  return Math.sqrt((dLp / SL) ** 2 + (dCp / SC) ** 2 + (dHp / SH) ** 2 + RT * (dCp / SC) * (dHp / SH));
}
// OKLab (Ottosson 2020) scaled ×100 so its distances sit on the ΔE scale. CIELab bends saturated blues toward
// purple, so ΔE00 matches a royal-blue shirt to a purple thread; OKLab keeps hue straight there and in skin tones.
// Lightness uses Ottosson's toe (L_r, as in Okhsl): plain OKLab stretches near-blacks, so a black dog matched
// 3371 Black Brown instead of 310 Black.
export function rgbToOklab(rgb: number[]): Lab {
  const [r,g,b]=rgb.map(v=>{v/=255;return v>0.04045?((v+0.055)/1.055)**2.4:v/12.92;});
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  const L=.2104542553*l+.793617785*m-.0040720468*s,k1=.206,k2=.03,k3=(1+k1)/(1+k2),Lr=(k3*L-k1+Math.sqrt((k3*L-k1)**2+4*k2*k3*L))/2;
  return [100*Lr,100*(1.9779984951*l-2.428592205*m+.4505937099*s),100*(.0259040371*l+.7827717662*m-.808675766*s)];
}
// Squared CIE76 — kept for fast palette-building comparisons where perceptual exactness is less critical.
function distance(a:number[],b:number[]) {return (a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;}
// Thread matching weighs hue/chroma above lightness: a greige wall stitched in a slightly lighter greige reads right,
// one stitched in an equally light pink-brown (3861) or a cold grey reads plainly wrong.
const CHROMA_WEIGHT=2;
const oklabMatch=(rgb:number[]):Lab=>{const [L,a,b]=rgbToOklab(rgb);return [L,a*CHROMA_WEIGHT,b*CHROMA_WEIGHT];};
// A thread more saturated than the colour it stands for costs extra: a soft greige turning pink or orange reads as
// plainly wrong, while one stitched a touch greyer still looks right. `a` is the image colour, `b` the thread.
const EXCESS=1.5;
// A hue shift costs more than the same loss of saturation: a neon lime past every floss should stitch as a duller
// chartreuse, not as Lemon (yellow) just because Lemon is equally bright. Scales with chroma, so neutrals barely move.
const HUE_WEIGHT=1.5;
export function oklabDistance(a:Lab,b:Lab):number{
  const ca=Math.hypot(a[1],a[2]),cb=Math.hypot(b[1],b[2]),over=Math.max(0,cb-ca),dC=cb-ca;
  const dH2=Math.max(0,(a[1]-b[1])**2+(a[2]-b[2])**2-dC*dC);
  return Math.sqrt((a[0]-b[0])**2+dC*dC+HUE_WEIGHT**2*dH2+(EXCESS*over)**2);
}
const threadLabs = DMC.map(t=>rgbToLab(t.rgb)), threadOklabs = DMC.map(t=>oklabMatch(t.rgb));
// The coordinates a metric compares (the `lab` arguments of colorDistance): chroma-weighted OKLab for "oklab", CIELab otherwise.
export const matchSpace=(rgb:number[],method:ColorDistance):Lab=>method==="oklab"?oklabMatch(rgb):rgbToLab(rgb);
// RGB metrics are normalised to a 0–100 range so palette diversity thresholds
// remain useful across formulas. Alpha is handled by sampling, never by thread matching.
export function colorDistance(a:number[],b:number[],method:ColorDistance="oklab",labA?:Lab,labB?:Lab):number {
  if(method==="oklab")return oklabDistance(labA??oklabMatch(a),labB??oklabMatch(b));
  if(method==="ciede2000")return deltaE00(labA??rgbToLab(a),labB??rgbToLab(b));
  const dr=a[0]-b[0],dg=a[1]-b[1],db=a[2]-b[2];
  const base=method==="bt709"?(.2126*dr*dr+.7152*dg*dg+.0722*db*db)/6.5025:(dr*dr+dg*dg+db*db)/19.5075;
  // RGB distances are mostly brightness, so a neon lime matched equally bright Lemon (yellow) over a duller green.
  // An OKLab hue-shift term (straight hue, unlike CIELab's blue→violet bend) keeps the hue; neutrals barely move.
  const A=oklabCached(a),B=oklabCached(b),dC=Math.hypot(A[1],A[2])-Math.hypot(B[1],B[2]);
  const dH2=Math.max(0,(A[1]-B[1])**2+(A[2]-B[2])**2-dC*dC);
  return Math.sqrt(base+RGB_HUE_WEIGHT**2*dH2);
}
const RGB_HUE_WEIGHT=1.5,oklabMemo=new Map<number,Lab>();
function oklabCached(rgb:number[]):Lab{
  const key=(rgb[0]<<16)|(rgb[1]<<8)|rgb[2];let v=oklabMemo.get(key);
  if(!v){if(oklabMemo.size>200_000)oklabMemo.clear();v=rgbToOklab(rgb);oklabMemo.set(key,v);}
  return v;
}
// The closest DMC threads to a colour by CIEDE2000 (Lab colour difference), same list as Stitchfully's "Closest Floss
// Matches" (DMC 3713 → 963, 761, 818, 225, 151). Used by the thread picker; the editor matches images with it too.
export function closestThreads(rgb:number[],count=5,exclude?:string):Thread[]{
  const lab=rgbToLab(rgb);
  return DMC.map((t,i)=>({t,d:deltaE00(lab,threadLabs[i])})).filter(x=>x.t.code!==exclude).sort((a,b)=>a.d-b.d).slice(0,count).map(x=>x.t);
}
export function nearestThread(rgb:number[],method:ColorDistance="oklab"): Thread {
  const lab=matchSpace(rgb,method),labs=method==="oklab"?threadOklabs:threadLabs;let best=0,min=Infinity;
  labs.forEach((v,i)=>{const d=colorDistance(rgb,DMC[i].rgb,method,lab,v);if(d<min){min=d;best=i;}});
  return DMC[best];
}

export function removeEdgeBackground(input: PixelBuffer, tolerance=28): PixelBuffer {
  const {width,height}=input,data=new Uint8ClampedArray(input.data),seen=new Uint8Array(width*height);
  const corners=[0,width-1,(height-1)*width,width*height-1].filter(i=>data[i*4+3]>128);
  if(!corners.length) return {...input,data};
  const bg=[0,1,2].map(c=>corners.reduce((sum,i)=>sum+data[i*4+c],0)/corners.length);
  const queue:number[]=[];
  const add=(i:number)=>{if(seen[i])return;seen[i]=1;const k=i*4;if(data[k+3]<20||distance([data[k],data[k+1],data[k+2]],bg)<=tolerance*tolerance){queue.push(i);}};
  for(let x=0;x<width;x++){add(x);add((height-1)*width+x);}for(let y=0;y<height;y++){add(y*width);add(y*width+width-1);}
  for(let n=0;n<queue.length;n++){const i=queue[n];data[i*4+3]=0;const x=i%width,y=Math.floor(i/width);if(x>0)add(i-1);if(x+1<width)add(i+1);if(y>0)add(i-width);if(y+1<height)add(i+width);}
  return {...input,data:unmixBackground(data,width,height,bg)};
}

// A cut-out background leaves the design's antialiased edge as opaque blends of the design and background colours
// (a light ring around a dark outline on white), which would become a ring of light stitches. Walking in from the
// removed (alpha 0) area, each pixel that is a blend of the background and the strongest design colour within `ring`
// pixels gets that design colour, with alpha for how much of it the blend holds. The walk stops at solid design
// pixels, so white details inside the design are never touched.
export function unmixBackground(data:Uint8ClampedArray,width:number,height:number,bg:number[],ring=3):Uint8ClampedArray{
  const src=data.slice(),done=new Uint8Array(width*height);let edge:number[]=[];
  const away=(k:number)=>(src[k]-bg[0])**2+(src[k+1]-bg[1])**2+(src[k+2]-bg[2])**2;
  for(let i=0;i<width*height;i++)if(src[i*4+3]===0){done[i]=1;edge.push(i);}
  for(let d=1;d<=ring&&edge.length;d++){
    const next:number[]=[];
    for(const i of edge){const x=i%width;for(const j of [x>0?i-1:-1,x+1<width?i+1:-1,i-width,i+width]){
      if(j<0||j>=width*height||done[j])continue;done[j]=1;
      const jx=j%width,jy=Math.floor(j/width);let f=-1,best=0;
      for(let y=Math.max(0,jy-ring);y<=Math.min(height-1,jy+ring);y++)for(let x2=Math.max(0,jx-ring);x2<=Math.min(width-1,jx+ring);x2++){const k=(y*width+x2)*4;if(src[k+3]&&away(k)>best){best=away(k);f=k;}}
      if(f<0||best<1)continue;
      const k=j*4,t=Math.max(0,Math.min(1,[0,1,2].reduce((sum,c)=>sum+(src[k+c]-bg[c])*(src[f+c]-bg[c]),0)/best));
      const residual=Math.max(...[0,1,2].map(c=>Math.abs(src[k+c]-(t*src[f+c]+(1-t)*bg[c]))));
      if(t>=.97||residual>24)continue;
      data[k]=src[f];data[k+1]=src[f+1];data[k+2]=src[f+2];data[k+3]=Math.round(src[k+3]*t);
      next.push(j);
    }}
    edge=next;
  }
  return data;
}

export function opaqueBounds(input: PixelBuffer) {
  let left=input.width,top=input.height,right=-1,bottom=-1;
  for(let y=0;y<input.height;y++)for(let x=0;x<input.width;x++)if(input.data[(y*input.width+x)*4+3]>32){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
  if(right<0)throw new Error("This image is empty or fully transparent. Choose an image with visible artwork.");
  return {left,top,width:right-left+1,height:bottom-top+1};
}

// A broad distribution of opaque colours indicates continuous-tone artwork. Ignore rare
// antialiasing colours so flat illustrations and lettering retain their detail sampler.
export function usesPhotoSampling(input: PixelBuffer, mode: ConversionSettings["sampling"] = "auto"): boolean {
  if(mode!=="auto")return mode==="photo";
  const bins=new Map<number,number>();
  const step=Math.max(1,Math.ceil(input.width*input.height/8192));
  let total=0;
  for(let i=0;i<input.width*input.height;i+=step){
    const k=i*4;if(input.data[k+3]<128)continue;
    const key=((input.data[k]>>3)<<10)|((input.data[k+1]>>3)<<5)|(input.data[k+2]>>3);
    bins.set(key,(bins.get(key)??0)+1);total++;
  }
  let covered=0,shades=0;
  for(const count of [...bins.values()].sort((a,b)=>b-a)){
    if(covered>=total*.9)break;
    covered+=count;shades++;
  }
  return shades>64;
}

// What the artwork puts in one square: how much of it is covered, and its strongest colours with their shares.
type Sample={coverage:number;colours:{rgb:number[];share:number;lab:Lab}[]};
// Outline strength (0-10) gives dark pixels extra weight, so thin dark outlines claim their squares and keep their colour.
function sampleCell(pixels: PixelBuffer, x0:number, y0:number, x1:number, y1:number, outline=0): Sample {
  const bins=new Map<number,{weight:number;r:number;g:number;b:number}>();
  let alpha=0;
  for(let y=Math.floor(y0);y<Math.ceil(y1);y++)for(let x=Math.floor(x0);x<Math.ceil(x1);x++){
    if(x<0||y<0||x>=pixels.width||y>=pixels.height)continue;
    const area=(Math.min(x+1,x1)-Math.max(x,x0))*(Math.min(y+1,y1)-Math.max(y,y0));
    const i=(y*pixels.width+x)*4,r=pixels.data[i],g=pixels.data[i+1],b=pixels.data[i+2];
    const dark=outline?Math.min(1,Math.max(0,(110-(.299*r+.587*g+.114*b))/70)):0;
    const base=area*pixels.data[i+3]/255,weight=base*(1+outline*dark);
    alpha+=base*(1+outline*.4*dark);
    // Sharp edges: faded antialiased fringe pixels count toward coverage but never choose the colour.
    if(weight<=0)continue;
    // Use 6-bit bins (64 levels per channel) instead of 5-bit (32 levels) to preserve subtle colour gradations.
    const key=((r>>2)<<12)|((g>>2)<<6)|(b>>2);
    const bin=bins.get(key)??{weight:0,r:0,g:0,b:0};
    bin.weight+=weight;bin.r+=r*weight;bin.g+=g*weight;bin.b+=b*weight;
    bins.set(key,bin);
  }
  // Colours stay as found, strongest first, rather than mixing outlines into a new muddy colour.
  // Near-identical shades (grain, JPEG noise) pool into one colour (ΔE < 10 to its strongest bin), else a noisy
  // background split over many bins loses squares it mostly covers to a flat colour, closing letter gaps.
  let total=0;const groups:{weight:number;r:number;g:number;b:number;lab:Lab}[]=[];
  for(const bin of Array.from(bins.values()).sort((a,b)=>b.weight-a.weight)){
    total+=bin.weight;
    const lab=rgbToLab([bin.r/bin.weight,bin.g/bin.weight,bin.b/bin.weight]),group=groups.find(g=>distance(g.lab,lab)<100);
    if(group){group.weight+=bin.weight;group.r+=bin.r;group.g+=bin.g;group.b+=bin.b;}else groups.push({...bin,lab});
  }
  const colours=groups.sort((a,b)=>b.weight-a.weight).slice(0,4).map(group=>{
    const rgb=[group.r/group.weight,group.g/group.weight,group.b/group.weight];
    return {rgb,share:group.weight/total,lab:rgbToLab(rgb)};
  });
  return {coverage:Math.min(1,alpha/((x1-x0)*(y1-y0))),colours};
}

// Whether a neighbour (in direction `s` along an axis) outweighs a square. A stroke split evenly across two squares
// goes to the one further along, so it still lands on a single stitch; `continues` says the square carries on at
// right angles (it is part of a stroke), so the tie never trims the first stitch off the end of a line.
const fuller=(neighbour:number,own:number,s:number,continues:boolean)=>neighbour>own+.02||(continues&&s>0&&neighbour>=own-.02);
// Neighbour directions as axes: across, down and both diagonals. AXES[k^1] is the axis at right angles to AXES[k].
const AXES=[[1,0],[0,1],[1,1],[1,-1]] as const;
// Squares the artwork partly covers would be blurry at low stitch counts if each one simply passed or failed a
// coverage threshold: shapes swell by their soft fringe, thin strokes come out two stitches wide or broken, and
// letters run together. Instead:
// - a square at least half covered is stitched, unless it sits in a narrow gap between two much fuller squares (the
//   inside of an "a", the space between two letters), which is kept open;
// - a less covered square that still meets `min` is stitched only when it carries a thin line: it is dropped when it
//   is the fainter edge of a fuller stitch beside it, so a stroke keeps one stitch on its strongest squares.
// `min` is one threshold, or one per square (safe areas keep their own).
export function selectStitches(coverage:ArrayLike<number>,width:number,height:number,min:number|ArrayLike<number>):Uint8Array{
  const inside=(x:number,y:number)=>x>=0&&y>=0&&x<width&&y<height;
  const at=(x:number,y:number)=>inside(x,y)?coverage[y*width+x]:0;
  const minAt=(x:number,y:number)=>typeof min==="number"?min:inside(x,y)?min[y*width+x]:1;
  // A neighbour "carries the line" when it meets its own square's threshold.
  const meets=(x:number,y:number)=>inside(x,y)&&at(x,y)>=minAt(x,y);
  const keep=new Uint8Array(width*height),faint:number[]=[];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x,c=coverage[i],m=minAt(x,y),solid=Math.max(.5,m);
    if(c<m)continue;
    if(c<solid)faint.push(i);
    keep[i]=c>=solid&&narrowGap(x,y,c)?0:1;
  }
  // Faintest first, so a stroke sheds its weaker side before its core is considered.
  faint.sort((a,b)=>coverage[a]-coverage[b]);
  for(const i of faint){
    const x=i%width,y=Math.floor(i/width),c=coverage[i];
    for(const [k,[dx,dy]] of AXES.entries())for(const s of [1,-1]){
      const fx=x+s*dx,fy=y+s*dy,[ox,oy]=AXES[k^1],continues=meets(x+ox,y+oy)||meets(x-ox,y-oy);
      if(!inside(fx,fy)||!keep[fy*width+fx]||!fuller(at(fx,fy),c,s,continues)||meets(x-s*dx,y-s*dy))continue;
      if(touchesOnly(x,y,fx,fy)){keep[i]=0;break;}
    }
  }
  return keep;
  // Dropping a square is safe only when every stitch around it also touches the fuller square beside it, so a
  // curve or a diagonal line never breaks.
  function touchesOnly(x:number,y:number,fx:number,fy:number){
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      const nx=x+dx,ny=y+dy;
      if((!dx&&!dy)||(nx===fx&&ny===fy)||!inside(nx,ny)||!keep[ny*width+nx])continue;
      if(Math.abs(nx-fx)>1||Math.abs(ny-fy)>1)return false;
    }
    return true;
  }
  function narrowGap(x:number,y:number,c:number){
    if(c>=.8)return false;
    return AXES.some(([dx,dy],k)=>{
      if(!inside(x+dx,y+dy)||!inside(x-dx,y-dy)||at(x+dx,y+dy)<c+.25||at(x-dx,y-dy)<c+.25)return false;
      // A gap runs between the two fuller sides; a dent in an edge has a full square behind it instead.
      const [ox,oy]=AXES[k^1];
      return at(x+ox,y+oy)<c+.2&&at(x-ox,y-oy)<c+.2;
    });
  }
}

// At low stitch counts a small distinct detail (an eye, a dot, a thin line in another colour) often covers only part
// of a square and loses it to the colour around it. A square takes its runner-up colour instead when that colour is
// clearly different, holds a real share of the square, is a small detail rather than an even texture, isn't already
// stitched next door, and the square is the strongest one for that colour across the detail, so the detail lands on
// exactly one row or column of stitches.
export function rescueDetails(samples:Sample[],keep:ArrayLike<number>,width:number,height:number):(number[]|null)[]{
  const near=(a:Lab,b:Lab,limit:number)=>distance(a,b)<limit*limit;
  const inside=(x:number,y:number)=>x>=0&&y>=0&&x<width&&y<height;
  const share=(x:number,y:number,lab:Lab)=>{
    if(!inside(x,y)||!keep[y*width+x])return 0;
    return samples[y*width+x].colours.reduce((sum,colour)=>sum+(near(colour.lab,lab,18)?colour.share:0),0);
  };
  return samples.map((sample,i)=>{
    if(!keep[i]||!sample.colours.length)return null;
    const [first,second]=sample.colours;
    // Lower threshold from 0.2 to 0.12 so finer colour details (hair, fabric texture) are recovered.
    if(!second||second.share<.12||near(first.lab,second.lab,25))return first.rgb;
    const x=i%width,y=Math.floor(i/width);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const j=(y+dy)*width+x+dx;
      if(inside(x+dx,y+dy)&&keep[j]&&samples[j].colours.length&&near(samples[j].colours[0].lab,second.lab,18))return first.rgb;
    }
    const own=share(x,y,second.lab);
    // A detail is small: plenty of the squares around it lack its colour altogether, unlike an even texture.
    let without=0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if((dx||dy)&&inside(x+dx,y+dy)&&share(x+dx,y+dy,second.lab)<.1)without++;
    if(without<2)return first.rgb;
    for(const [k,[dx,dy]] of AXES.entries()){
      const [ox,oy]=AXES[k^1],continues=share(x+ox,y+oy,second.lab)>=.1||share(x-ox,y-oy,second.lab)>=.1;
      for(const s of [1,-1])
        if(inside(x+s*dx,y+s*dy)&&fuller(share(x+s*dx,y+s*dy,second.lab),own,s,continues)&&share(x-s*dx,y-s*dy,second.lab)<.1)return first.rgb;
    }
    return second.rgb;
  });
}

// [horizontal offset, row offset, fraction of quantisation error]. Horizontal
// offsets are mirrored on alternate rows to avoid directional streaks.
const DIFFUSION_KERNELS={
  "floyd-steinberg":[[1,0,7/16],[-1,1,3/16],[0,1,5/16],[1,1,1/16]],
  atkinson:[[1,0,1/8],[2,0,1/8],[-1,1,1/8],[0,1,1/8],[1,1,1/8],[0,2,1/8]],
  jarvis:[[1,0,7/48],[2,0,5/48],[-2,1,3/48],[-1,1,5/48],[0,1,7/48],[1,1,5/48],[2,1,3/48],[-2,2,1/48],[-1,2,3/48],[0,2,5/48],[1,2,3/48],[2,2,1/48]],
  stucki:[[1,0,8/42],[2,0,4/42],[-2,1,2/42],[-1,1,4/42],[0,1,8/42],[1,1,4/42],[2,1,2/42],[-2,2,1/42],[-1,2,2/42],[0,2,4/42],[1,2,2/42],[2,2,1/42]],
  sierra:[[1,0,5/32],[2,0,3/32],[-2,1,2/32],[-1,1,4/32],[0,1,5/32],[1,1,4/32],[2,1,2/32],[-1,2,2/32],[0,2,3/32],[1,2,2/32]],
} as const;

// Photo clean-up before sampling: the long edge is capped at this many pixels.
const PHOTO_EDGE=1200;
// Long edge of the copy the 30+ thread palette is found on (a 1200px catalogue pass took ~30s).
const CATALOG_EDGE=100;
const shrink=(p:PixelBuffer,edge:number)=>{const k=Math.min(1,edge/Math.max(p.width,p.height));return lanczos(p,{left:0,top:0,width:p.width,height:p.height},Math.max(1,Math.round(p.width*k)),Math.max(1,Math.round(p.height*k)));};
// Lanczos-3 resize of `view` (source pixels, fractional allowed) to toWidth × toHeight, with pica's synchronous core
// (premultiplied alpha), so it runs the same in the conversion worker and on the server.
function lanczos(src:PixelBuffer,view:{left:number;top:number;width:number;height:number},toWidth:number,toHeight:number):PixelBuffer{
  const data=resize({src:src.data,width:src.width,height:src.height,toWidth,toHeight,scaleX:toWidth/view.width,scaleY:toHeight/view.height,offsetX:view.left,offsetY:view.top,filter:"lanczos3"});
  return {width:toWidth,height:toHeight,data:new Uint8ClampedArray(data.buffer,data.byteOffset,data.length)};
}
// Light denoise: a 3×3 [1 2 1] blur in premultiplied alpha (transparent pixels lend no colour), so sensor noise and
// JPEG speckle don't fill the colour histogram with one-pixel shades.
export function denoise(p:PixelBuffer):PixelBuffer{
  const {width:w,height:h,data:s}=p,a=new Float32Array(s.length),b=new Float32Array(s.length),out=new Uint8ClampedArray(s.length);
  for(let i=0;i<s.length;i+=4){const al=s[i+3]/255;a[i]=s[i]*al;a[i+1]=s[i+1]*al;a[i+2]=s[i+2]*al;a[i+3]=s[i+3];}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,l=(y*w+Math.max(0,x-1))*4,r=(y*w+Math.min(w-1,x+1))*4;for(let c=0;c<4;c++)b[i+c]=(a[l+c]+2*a[i+c]+a[r+c])/4;}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4,u=(Math.max(0,y-1)*w+x)*4,d=(Math.min(h-1,y+1)*w+x)*4,al=(b[u+3]+2*b[i+3]+b[d+3])/4;
    out[i+3]=al;if(!al)continue;
    for(let c=0;c<3;c++)out[i+c]=(b[u+c]+2*b[i+c]+b[d+c])/4*255/al;
  }
  return {width:w,height:h,data:out};
}
// Outline strength on photos: dark lines thinner than a stitch would average away in the resize, so each pixel moves
// toward the darkest pixel within `radius`, by how dark that pixel is × strength (fully at 10).
function darkenOutlines(p:PixelBuffer,radius:number,outline:number):PixelBuffer{
  const {width:w,height:h,data:s}=p,lum=(d:Uint8ClampedArray,i:number)=>.299*d[i]+.587*d[i+1]+.114*d[i+2];
  // Separable box minimum (by luminance, opaque pixels only), carrying the darkest pixel's colour.
  const pass=(src:Uint8ClampedArray,dx:number,dy:number)=>{
    const out=new Uint8ClampedArray(src);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4;let best=i,bl=lum(src,i);
      for(let t=-radius;t<=radius;t++){const xx=x+t*dx,yy=y+t*dy;if(!t||xx<0||yy<0||xx>=w||yy>=h)continue;const j=(yy*w+xx)*4;if(src[j+3]&&lum(src,j)<bl){bl=lum(src,j);best=j;}}
      out[i]=src[best];out[i+1]=src[best+1];out[i+2]=src[best+2];
    }
    return out;
  };
  const min=pass(pass(s,1,0),0,1),out=new Uint8ClampedArray(s);
  for(let i=0;i<s.length;i+=4){
    const t=Math.min(1,Math.max(0,(110-lum(min,i))/70))*outline/10;
    for(let c=0;c<3;c++)out[i+c]=s[i+c]+(min[i+c]-s[i+c])*t;
  }
  return {width:w,height:h,data:out};
}
// Physical size for standard Aida worked over one square: inches = stitches ÷ count (× squares stitched over).
export const stitchesForInches=(inches:number,count:number,over=1)=>Math.round(inches*count/over);
export const inchesForStitches=(stitches:number,count:number,over=1)=>stitches*over/count;

// The threads a conversion may use: the catalogue minus excluded codes, limited to the inventory when one is set.
export function availableThreads(settings:Pick<ConversionSettings,"excludedColors"|"inventory">):Thread[]{
  const excluded=new Set(settings.excludedColors??[]),inventory=settings.inventory?.length?new Set(settings.inventory):null;
  return DMC.filter(t=>!excluded.has(t.code)&&(!inventory||inventory.has(t.code)));
}
// Keyed by hex, not code: a standard-colour thread shares its code with the real-floss one but not its colour.
const labCache=new Map<string,Lab>(DMC.map((t,i)=>[t.hex,threadLabs[i]])),oklabCache=new Map<string,Lab>(DMC.map((t,i)=>[t.hex,threadOklabs[i]]));

// The outline coverage for every square: the main setting, or a safe area's own (the last area drawn wins).
export function outlineThresholds(settings:Pick<ConversionSettings,"coverage"|"safeAreas">,width:number,height:number):number|Float32Array{
  if(!settings.safeAreas?.length)return settings.coverage;
  const min=new Float32Array(width*height).fill(settings.coverage);
  for(const a of settings.safeAreas){
    if(![a.x,a.y,a.width,a.height].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||!(a.coverage>=.05&&a.coverage<=.9))throw new Error("Invalid safe area.");
    // A square belongs to the area when its centre is inside, so an area keeps the same squares at any chart width.
    for(let y=Math.max(0,Math.round(a.y*height));y<Math.min(height,Math.round((a.y+a.height)*height));y++)for(let x=Math.max(0,Math.round(a.x*width));x<Math.min(width,Math.round((a.x+a.width)*width));x++)min[y*width+x]=a.coverage;
  }
  return min;
}
// Where the artwork lands: `view` (source pixels) maps onto `content` (chart squares) in a width × height chart.
// `pixels` has its background already removed when the settings ask for it. Backstitch tracing uses the same mapping.
// Square edges in source pixels along one axis (count+1 of them). Each edge moves up to 0.45 of a square onto the
// strongest colour edge nearby, so a block of pixel art (an eye two blocks wide) fills whole squares instead of being
// split across three; flat artwork gets crisper boundaries the same way. Smooth areas keep the even spacing.
export function snapGrid(p:PixelBuffer,start:number,length:number,count:number,axis:"x"|"y"):number[]{
  const even=Array.from({length:count+1},(_,i)=>start+i*length/count),cell=length/count;
  if(cell<3)return even;
  const n=axis==="x"?p.width:p.height,m=axis==="x"?p.height:p.width,edge=new Float64Array(n+1),d=p.data;
  // Runs: lengths of opaque same-colour stretches. Only blocky art (typical run ≥ 0.6 square) is snapped: in finer
  // artwork narrower squares would just inflate the coverage of thin lines.
  const runs=new Uint32Array(n+1);
  for(let b=0;b<m;b++){
    let from=0;
    for(let a=1;a<=n;a++){
      const i=(axis==="x"?b*p.width+a:a*p.width+b)*4,j=(axis==="x"?b*p.width+a-1:(a-1)*p.width+b)*4;
      const cut=a===n||(d[i+3]>=128||d[j+3]>=128)&&Math.abs(d[i]-d[j])+Math.abs(d[i+1]-d[j+1])+Math.abs(d[i+2]-d[j+2])+Math.abs(d[i+3]-d[j+3])>60;
      if(!cut)continue;
      if(a<n)edge[a]++;
      if(d[j+3]>=128)runs[a-from]++;
      from=a;
    }
  }
  let half=runs.reduce((t,v)=>t+v,0)/2,median=0;
  while(half>0)half-=runs[++median]??Infinity;
  if(median<cell*.6)return even;
  // Best path through candidate positions (dynamic programming): edges stay in order, squares at least half a square wide.
  const r=Math.floor(cell*.45),score=(x:number)=>x>0&&x<n?edge[x]:0,picks:number[][]=[],best:number[][]=[],back:number[][]=[];
  for(let i=0;i<=count;i++){
    const c=Math.round(even[i]),cand=i===0||i===count?[even[i]]:Array.from({length:2*r+1},(_,k)=>c-r+k);
    const total:number[]=[],from:number[]=[];
    cand.forEach((x,k)=>{
      if(!i){total[k]=0;from[k]=0;return;}
      let top=-Infinity,arg=0;
      picks[i-1].forEach((px,q)=>{if(x-px>=cell/2&&best[i-1][q]>top){top=best[i-1][q];arg=q;}});
      total[k]=top+score(Math.round(x));from[k]=arg;
    });
    picks.push(cand);best.push(total);back.push(from);
  }
  const out=new Array<number>(count+1);
  for(let i=count,k=0;i>=0;i--){out[i]=picks[i][k];k=back[i][k];}
  return out;
}
// Block size (source px) of pixel art inside `view`, or 0 when it isn't pixel art. Same-colour runs of pixel art
// cluster at one block width (AI art: blocks a little uneven), with almost nothing shorter apart from 1–2 px fringes.
export function pixelBlockSize(p:PixelBuffer,view:{left:number,top:number,width:number,height:number}):number{
  const d=p.data,l=Math.max(0,Math.floor(view.left)),t=Math.max(0,Math.floor(view.top));
  const r=Math.min(p.width,Math.ceil(view.left+view.width)),b=Math.min(p.height,Math.ceil(view.top+view.height));
  // Each axis on its own (runs touching the view edge say nothing about block size); real pixel art agrees on both.
  const axisBlock=(axis:"x"|"y")=>{
    const [a0,a1,c0,c1]=axis==="x"?[l,r,t,b]:[t,b,l,r],hist=new Uint32Array(a1-a0+2),edges=new Uint32Array(a1-a0);
    for(let c=c0;c<c1;c++){
      let from=a0;
      for(let a=a0+1;a<a1;a++){
        const i=(axis==="x"?c*p.width+a:a*p.width+c)*4,j=(axis==="x"?c*p.width+a-1:(a-1)*p.width+c)*4;
        if(!((d[i+3]>=128||d[j+3]>=128)&&Math.abs(d[i]-d[j])+Math.abs(d[i+1]-d[j+1])+Math.abs(d[i+2]-d[j+2])+Math.abs(d[i+3]-d[j+3])>60))continue;
        edges[a-a0]++;
        if(from>a0&&d[j+3]>=128&&a-from>=3)hist[a-from]++;
        from=a;
      }
    }
    let peak=0,top=0,all=0;
    for(let i=3;i<hist.length;i++){all+=hist[i];const s=hist[i-1]+hist[i]+(hist[i+1]??0);if(s>top){top=s;peak=i;}}
    let inPeak=0,sum=0,below=0;
    for(let i=3;i<hist.length&&i<=peak*1.2;i++){if(i>=peak*.8){inPeak+=hist[i];sum+=i*hist[i];}else below+=hist[i];}
    if(peak<3||inPeak<20||below>inPeak*.6||inPeak<all*.15)return 0;
    // Lattice: pixel-art edges stack on about one line per block (±1 px), curved line art spreads them everywhere.
    const block=sum/inPeak,sorted=[...edges].sort((x,y)=>y-x),total=sorted.reduce((x,y)=>x+y,0);
    return sorted.slice(0,Math.ceil(3*(a1-a0)/block)).reduce((x,y)=>x+y,0)>=total*.6?block:0;
  };
  const bx=axisBlock("x"),by=axisBlock("y");
  return bx&&by&&Math.abs(bx-by)<=.15*Math.min(bx,by)?(bx+by)/2:0;
}
export function artworkPlacement(pixels:PixelBuffer,settings:ConversionSettings){
  const bounds=settings.crop?opaqueBounds(pixels):{left:0,top:0,width:pixels.width,height:pixels.height};
  const width=settings.width,height=settings.height??Math.max(1,Math.round(width*bounds.height/bounds.width));
  if(height>MAX_HEIGHT)throw new Error(`This image is very tall. Reduce stitch width or crop it before importing (maximum height: ${MAX_HEIGHT} stitches).`);
  // The image only stretches when the user picks "stretch". "fit" scales it to fit inside the canvas and leaves the rest unstitched; "fill" scales it
  // to cover the canvas and crops the overflow at cropX/cropY (0 = left/top, 1 = right/bottom).
  let content={x:0,y:0,width,height},view={...bounds};
  // "stretch" (explicit user choice only) maps the whole image onto the canvas, changing its proportions.
  if(settings.height!==undefined&&settings.fit!=="stretch"){
    const fill=settings.fit==="fill",scale=fill?Math.max(width/bounds.width,height/bounds.height):Math.min(width/bounds.width,height/bounds.height);
    if(fill){
      const vw=width/scale,vh=height/scale,fx=Math.max(0,Math.min(1,settings.cropX??.5)),fy=Math.max(0,Math.min(1,settings.cropY??.5));
      view={left:bounds.left+(bounds.width-vw)*fx,top:bounds.top+(bounds.height-vh)*fy,width:vw,height:vh};
    }else{
      const cw=Math.max(1,Math.min(width,Math.round(bounds.width*scale))),ch=Math.max(1,Math.min(height,Math.round(bounds.height*scale)));
      content={x:Math.floor((width-cw)/2),y:Math.floor((height-ch)/2),width:cw,height:ch};
    }
  }
  // Pixel art: one block = a whole number of stitches, else some blocks get 2 stitches and others 1 (or vanish) and
  // 1-block details like the gaps in lettering are lost. Shrinks the artwork (≤30%) inside the same chart, never grows it.
  if(settings.fit!=="fill"&&settings.fit!=="stretch"&&!usesPhotoSampling(pixels,settings.sampling)){
    const block=pixelBlockSize(pixels,view),nw=block?Math.round(view.width/block):0,nh=block?Math.round(view.height/block):0;
    const s=nw&&nh?Math.min(content.width/nw,content.height/nh):0,k=Math.floor(s);
    if(k>=1&&k/s>=.7&&(nw*k!==content.width||nh*k!==content.height))
      content={x:content.x+Math.floor((content.width-nw*k)/2),y:content.y+Math.floor((content.height-nh*k)/2),width:nw*k,height:nh*k};
  }
  return {width,height,content,view};
}
export function convertPixels(input: PixelBuffer, settings: ConversionSettings, title="Untitled pattern", progress?:(stage:string)=>void): Pattern {
  if(!Number.isFinite(settings.width)||settings.width<12||settings.width>MAX_WIDTH||!Number.isInteger(settings.width))throw new Error(`Choose a width between 12 and ${MAX_WIDTH} stitches.`);
  if(settings.height!==undefined&&(!Number.isInteger(settings.height)||settings.height<12||settings.height>MAX_HEIGHT))throw new Error(`Choose a height between 12 and ${MAX_HEIGHT} stitches.`);
  if(!Number.isInteger(settings.colors)||settings.colors<1||settings.colors>150)throw new Error("Choose between 1 and 150 thread colours.");
  if(!Number.isFinite(settings.coverage)||settings.coverage<.05||settings.coverage>.9)throw new Error("Invalid outline coverage setting.");
  // The chosen colour distance applies to every mode, 2-thread blends included (BT.709 gives their original sepia look).
  const method=settings.colorDistance??"oklab",spaceCache=method==="oklab"?oklabCache:labCache;
  const photo=usesPhotoSampling(input,settings.sampling);
  progress?.("Resizing");
  const pixels=settings.removeBackground?removeEdgeBackground(input):input;
  opaqueBounds(pixels);
  const {width,height,content,view}=artworkPlacement(pixels,settings);
  const outline=Math.max(0,Math.min(10,settings.outlineBoost??0));
  // Photos (as Stitchfully): clean the image first (the trimmed view, long edge capped at PHOTO_EDGE, light denoise),
  // then Lanczos-resize it to the chart and take one pixel per square. Artwork keeps area sampling (sampleCell).
  const k=Math.min(1,PHOTO_EDGE/Math.max(view.width,view.height));
  const clean=photo?denoise(lanczos(pixels,view,Math.max(1,Math.round(view.width*k)),Math.max(1,Math.round(view.height*k)))):null;
  // Outline strength sets how far dark lines spread before the resize: up to half a stitch at 10 (at least one pixel).
  const reach=clean&&outline?Math.max(1,Math.round(clean.width/content.width/2*outline/10)):0;
  const chart=clean&&lanczos(reach?darkenOutlines(clean,reach,outline):clean,{left:0,top:0,width:clean.width,height:clean.height},content.width,content.height);
  const samples:Sample[]=[],empty:Sample={coverage:0,colours:[]};
  const cols=chart?[]:snapGrid(pixels,view.left,view.width,content.width,"x"),rows=chart?[]:snapGrid(pixels,view.top,view.height,content.height,"y");
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const cx=x-content.x,cy=y-content.y;
    if(cx<0||cy<0||cx>=content.width||cy>=content.height){samples.push(empty);continue;}
    if(chart){
      const j=(cy*content.width+cx)*4,rgb=[chart.data[j],chart.data[j+1],chart.data[j+2]];
      samples.push(chart.data[j+3]?{coverage:chart.data[j+3]/255,colours:[{rgb,share:1,lab:rgbToLab(rgb)}]}:empty);continue;
    }
    samples.push(sampleCell(pixels,cols[cx],rows[cy],cols[cx+1],rows[cy+1],outline));
  }
  // Partly transparent squares are decided once, here: stitched in a real thread or left unstitched.
  const keep=selectStitches(samples.map(sample=>sample.colours.length?sample.coverage:0),width,height,outlineThresholds(settings,width,height));
  const sampled=photo?samples.map((sample,i)=>keep[i]?sample.colours[0]?.rgb??null:null):rescueDetails(samples,keep,width,height);
  const richness=Math.max(0,Math.min(1,settings.richness??0)),graded=new Map<string,number[]>();
  const grade=(rgb:number[])=>{if(!richness)return rgb;const key=rgb.join(",");let v=graded.get(key);if(!v){v=enrichColour(rgb,richness);graded.set(key,v);}return v;};
  const colours=sampled.map(rgb=>rgb&&grade(rgb));
  if(!colours.some(Boolean))throw new Error("No stitches survived conversion. Increase width or lower outline coverage.");
  progress?.("Choosing threads");
  const catalog=availableThreads(settings),catalogLabs=catalog.map(t=>spaceCache.get(t.hex)??matchSpace(t.rgb,method));
  const locked=catalog.filter(t=>settings.lockedColors?.includes(t.code));
  // Optional chroma scale before matching (photo imports use 1.1 with OKLab, whose chroma penalty otherwise lands a touch grey; 1 with CIEDE2000).
  const tone=photo&&(method==="oklab"||method==="ciede2000")?Math.max(.5,Math.min(1.2,settings.photoChroma??1)):1;
  // Optional midtone lift for photos (blacks and whites stay put). Off by default: dmc.json holds how each floss
  // actually looks (darker and richer than nominal screen colours), so matching already lands on the right shade.
  const lift=photo?Math.max(0,Math.min(.5,settings.photoLift??0)):0;
  const toLab=(rgb:number[]):Lab=>{const lab=matchSpace(rgb,method);const L=lab[0]+lift*lab[0]*(100-lab[0])/100;return tone===1&&!lift?lab:[L,lab[1]*tone,lab[2]*tone];};
  const colourLabs=colours.map(rgb=>rgb&&toLab(rgb));
  // Photos choose threads from the cleaned image's colours (each unique colour with its pixel count), not the chart samples.
  let source:{colours:(number[]|null)[];labs:(Lab|null)[];counts?:number[]}={colours,labs:colourLabs};
  if(clean){
    const seen=new Map<number,number>(),d=clean.data;
    for(let i=0;i<d.length;i+=4)if(d[i+3]>=128){const key=(d[i]<<16)|(d[i+1]<<8)|d[i+2];seen.set(key,(seen.get(key)??0)+1);}
    const unique=[...seen.keys()].map(key=>grade([key>>16,(key>>8)&255,key&255]));
    source={colours:unique,labs:unique.map(toLab),counts:[...seen.values()]};
  }
  // Auto mode prunes shades worth less than this much average error (OKLab distances run smaller, so its bar is lower,
  // tuned to keep a similar thread count); a fixed count keeps any thread that helps at all. Photos keep far more
  // shades (about 80 instead of 22, up to 100): shirts, skin and skies need neighbouring tones to step smoothly, not jump.
  const minGain=!settings.autoColors?.01:(method==="oklab"?.03:.15)/(photo?15:1);
  // Blends: two threads in the needle (`blendStrands`, smoothest) or mixed across stitches, one thread per stitch.
  const mixStitches=Boolean(settings.blends&&!settings.blendStrands);
  // Only photos are dithered: artwork (logos, lettering, flat colour) stays clean even with dithering chosen. Photos
  // default ("auto") to the tuned Floyd-Steinberg at 50%, except with blends, whose palettes are built for undithered
  // matching. Benchmark (horse, wedding; 32 threads) vs classic: ΔE 4.9/7.0 → 4.3/5.2, grain 2.2/6.8 → 1.5/3.8.
  const dither=settings.dithering,autoDither=!dither||dither==="auto";
  const chosenDither=!photo||dither==="none"?"none":!dither||dither==="auto"?(settings.blends?"none":"floyd-steinberg"):dither;
  // Chosen dithering gets the classic palette: every requested slot filled from clusters of the image, mixing threads
  // included (violets, greys among sepia), as Stitchfully does; dithering then blends them freely.
  const fsChosen=chosenDither!=="none"&&!settings.blends;
  // 30+ fixed colours on a photo: palette from dithering the cleaned image onto the whole catalogue (Stitchfully).
  const catalogDither=clean&&!settings.autoColors&&!settings.blends&&settings.colors>=30?shrink(clean,CATALOG_EDGE):null;
  const solid=fsChosen||catalogDither?[]:selectPalette(source.colours,source.labs,{max:settings.autoColors?(photo?100:50):settings.colors,method,catalog,catalogLabs,locked,minGain,weightPower:photo?1:undefined,counts:source.counts});
  const unique=(threads:Thread[])=>[...new Map([...locked,...threads].map(t=>[t.code,t])).values()];
  const palette=catalogDither?unique(ditheredCatalogPalette(catalogDither.data,catalogDither.width,catalogDither.height,catalog,catalogLabs,settings.colors)):fsChosen?unique(clusterPalette(source.colours,source.labs,catalog,catalogLabs,method,settings.colors,source.counts)):!settings.blends?solid:settings.blendStrands?[...solid,...chooseBlends(colours,colourLabs,solid,method,settings.maxBlends)]:mixPalette(colours,solid,catalog,settings.colors);
  const paletteLabs=palette.map(t=>spaceCache.get(t.hex)??matchSpace(t.rgb,method));
  progress?.("Matching stitches");
  // Dithering: error-diffuse quantisation across the stitch grid. Off unless chosen: with ~50 threads, plain nearest-thread
  // matching gives photos clean shade bands (skies, water, shirts) and legible lettering, where Floyd-Steinberg
  // scattered checkerboard noise and confetti stitches through every flat area.
  // Blended shading is dithering over a palette chosen for mixing: Floyd-Steinberg unless another style is picked.
  const ditheringMode=mixStitches?"floyd-steinberg":chosenDither;
  let cells:number[];
  if(ditheringMode==="classic"){
    // Classic: plain image-q Floyd-Steinberg in sRGB, no clamping or edge limits. Unstitched squares hold an exact
    // palette colour, so they pass on no error.
    const data=new Uint8Array(width*height*4);
    colours.forEach((rgb,i)=>data.set(rgb??palette[0].rgb,i*4));
    const index=ditherOnto(data,width,height,palette,method);
    cells=colours.map((rgb,i)=>rgb?index[i]:-1);
  }else if(ditheringMode==="none"){
    // Match the original sample directly, avoiding a second quantisation through a
    // full-catalogue thread that may not even belong to the selected palette.
    const remap=new Map<string,number>();
    cells=colours.map((rgb,i)=>{
      if(!rgb)return -1;
      const key=rgb.join(","),cached=remap.get(key);if(cached!==undefined)return cached;
      const lab=colourLabs[i]!;let best=0,error=Infinity;
      paletteLabs.forEach((entry,index)=>{const d=colorDistance(rgb,palette[index].rgb,method,lab,entry);if(d<error){error=d;best=index;}});
      remap.set(key,best);return best;
    });
  }else{
    // Error diffusion in linear light: neighbouring stitches mix as light does, so carrying the error there makes a
    // patch of two threads average to the right colour (sRGB or Lab error overshoots darks and leaves visible speckle).
    // Candidates per stitch (CIELab ΔE to its own colour): its nearest thread, the second nearest if within
    // `secondLimit`, any within `blendLimit`; also within `guard` in the matching metric. So dithering mixes the shades either side of the colour,
    // never unrelated hues (pink in skin, blue in a field). Benchmark (13 photos, 36 threads, BT.709) vs the old sRGB/Lab
    // diffusion: blurred ΔE 3.3 → 3.0, stray stitches 16.6 → 10.6 per 100, hue flips 7.8% → 3.2%. Error stops at strong
    // colour edges and silhouettes, and is clamped, so out-of-gamut colours can't pile it up.
    const strength=Math.max(0,Math.min(1,settings.ditherStrength??(mixStitches||autoDither?.5:1)));
    // Chosen dithering mixes freely, classic Floyd-Steinberg (Stitchfully's smooth look); 1-thread blended shading keeps
    // tight limits, its palette is built for close-shade mixing.
    const residualLimit=mixStitches?.12:.2,edgeLimit=25,blendLimit=mixStitches?2:Infinity,secondLimit=mixStitches?5:Infinity,guard=mixStitches?(method==="bt709"||method==="rgb"?18:6):Infinity;
    const lockedIdx=new Set(palette.flatMap((t,p)=>settings.lockedColors?.includes(t.code)?[p]:[]));
    const lin=colours.map(rgb=>rgb?rgb.map(toLinear):null),palLin=palette.map(t=>t.rgb.map(toLinear));
    const cie=colours.map(rgb=>rgb?rgbToLab(rgb):null),palCie=palette.map(t=>labCache.get(t.hex)??rgbToLab(t.rgb));
    const err=new Float32Array(width*height*3);
    cells=new Array(width*height).fill(-1);
    for(let row=0;row<height;row++){
      // Serpentine scan avoids directional streaks.
      const ltr=row%2===0;
      for(let k=0;k<width;k++){
        const col=ltr?k:width-1-k,i=row*width+col,want=lin[i];
        if(!want)continue;
        const corrected=want.map((v,c)=>Math.max(0,Math.min(1,v+Math.max(-residualLimit,Math.min(residualLimit,err[i*3+c])))));
        const rgb=corrected.map(v=>toSrgb(v)),lab=matchSpace(rgb,method);
        const own=palCie.map(p=>Math.sqrt(distance(cie[i]!,p))),[nearest,second=nearest]=[...own].sort((x,y)=>x-y),limit=Math.max(nearest+blendLimit,Math.min(second,nearest+secondLimit));
        // Also within `guard` of the nearest in the matching metric itself (its chroma penalty catches over-bright threads).
        const metric=palette.map((t,p)=>colorDistance(colours[i]!,t.rgb,method,colourLabs[i]!,paletteLabs[p])),closest=Math.min(...metric);
        let best=-1,bestD=Infinity;
        for(let p=0;p<palette.length;p++){
          if((own[p]>limit||metric[p]>closest+guard)&&!lockedIdx.has(p))continue;
          const d=colorDistance(rgb,palette[p].rgb,method,lab,paletteLabs[p]);
          if(d<bestD){bestD=d;best=p;}
        }
        if(best<0)best=metric.indexOf(closest);// the two filters can disagree on which thread is nearest
        cells[i]=best;
        const e=corrected.map((v,c)=>(v-palLin[best][c])*strength);
        for(const [dx,dy,w] of DIFFUSION_KERNELS[ditheringMode]){
          const r=row+dy,cc=col+(ltr?dx:-dx);
          if(r<0||r>=height||cc<0||cc>=width)continue;
          const n=r*width+cc;
          if(!cie[n]||Math.sqrt(distance(cie[i]!,cie[n]!))>edgeLimit)continue;
          for(let c=0;c<3;c++)err[n*3+c]+=e[c]*w;
        }
      }
    }
  }
  // Despeckle thresholds are CIELab ΔE whatever metric matched the stitches.
  const cieLabs=palette.map(t=>labCache.get(t.hex)??rgbToLab(t.rgb));
  if(photo&&ditheringMode==="none")cells=despeckle(cells,width,height,cieLabs);
  const usedIndices=new Set(cells.filter(c=>c>=0));
  // Locked threads stay in the key even when no stitch ended up on them: the user asked for them.
  const indices=palette.map((_,i)=>i).filter(i=>usedIndices.has(i)||settings.lockedColors?.includes(palette[i].code));
  const indexMap=new Map(indices.map((old,i)=>[old,i]));
  const used=indices.map(i=>palette[i]);
  cells=cells.map(c=>c<0?-1:indexMap.get(c)!);
  return {version:1,title,width,height,cells,palette:used,fabricCount:14,strands:2,notes:"",testStitched:false,canvas:{left:0,top:0,width,height}};
}
// Photos: a lone stitch (no same-colour neighbour) in a near shade of the colour around it is one more thread change for
// almost no visible detail; it takes that colour. Lettering, highlights and edges contrast with their surroundings
// (gap ≥ `shade` CIELab ΔE) and lines always have a same-colour neighbour, so they stay. Never unstitches anything.
export function despeckle(cells:number[],width:number,height:number,labs:Lab[],shade=16):number[]{
  return cells.map((c,i)=>{
    if(c<0)return c;
    const x=i%width,y=Math.floor(i/width),counts=new Map<number,number>();
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      if(!dx&&!dy)continue;
      const xx=x+dx,yy=y+dy;
      if(xx<0||yy<0||xx>=width||yy>=height)continue;
      const n=cells[yy*width+xx];
      if(n===c)return c;
      if(n>=0)counts.set(n,(counts.get(n)??0)+1);
    }
    let best=-1,most=0;
    for(const [n,k] of counts)if(k>most||(k===most&&n<best)){best=n;most=k;}
    return most>=4&&Math.sqrt(distance(labs[c],labs[best]))<shade?best:c;
  });
}
// Threads for blended shading. With dithering, neighbouring stitches average, so a palette is judged by how closely
// each image colour can be made from two threads side by side (25/50/75% mixes, in linear light), not just by its single
// nearest thread. Each pair is charged for its contrast, because a mix of far-apart shades shows as a coarse pattern
// up close; so the slots fill with threads at small steps in between (off-hue ones too, as long as they mix right).
export function mixPalette(colours:(number[]|null)[],palette:Thread[],catalog:Thread[],max:number):Thread[]{
  const lab=(t:Thread)=>labCache.get(t.hex)??rgbToLab(t.rgb),cie=colours.map(c=>c?rgbToLab(c):null);
  const hist=colorHistogram(colours,cie,400,1),H=hist.length,chosen=[...palette],have=new Set(chosen.map(t=>t.code));
  const cand=catalog.filter(t=>!have.has(t.code)&&hist.some(h=>distance(h.lab,lab(t))<400));
  const contrast=1;
  const d=(h:number,l:Lab)=>Math.sqrt(distance(hist[h].lab,l));
  // Lowest error each colour gets from one thread, or from mixing `a` with `b`.
  const pairInto=(best:Float64Array,a:Thread,b:Thread)=>{
    const la=a.rgb.map(toLinear),lb=b.rgb.map(toLinear),cost=contrast*Math.sqrt(distance(lab(a),lab(b)));
    for(const r of [.25,.5,.75]){const m=rgbToLab(la.map((v,c)=>toSrgb(r*v+(1-r)*lb[c])));for(let h=0;h<H;h++){const e=d(h,m)+cost;if(e<best[h])best[h]=e;}}
  };
  const err=new Float64Array(H).fill(Infinity);
  chosen.forEach((t,i)=>{for(let h=0;h<H;h++)err[h]=Math.min(err[h],d(h,lab(t)));for(let j=0;j<i;j++)pairInto(err,t,chosen[j]);});
  const withCand=cand.map(c=>{const best=new Float64Array(H);for(let h=0;h<H;h++)best[h]=d(h,lab(c));for(const t of chosen)pairInto(best,c,t);return best;});
  const used=new Set<number>(),total=hist.reduce((n,h,i)=>n+h.weight*err[i],0);
  while(chosen.length<max){
    let pick=-1,gain=0;
    withCand.forEach((best,c)=>{if(used.has(c))return;let g=0;for(let h=0;h<H;h++)if(best[h]<err[h])g+=hist[h].weight*(err[h]-best[h]);if(g>gain){gain=g;pick=c;}});
    if(pick<0||gain<total*.002)break;
    used.add(pick);const t=cand[pick];chosen.push(t);
    for(let h=0;h<H;h++)err[h]=Math.min(err[h],withCand[pick][h]);
    withCand.forEach((best,c)=>{if(!used.has(c))pairInto(best,cand[c],t);});
  }
  return chosen;
}
// Palette for chosen dithering, the classic way: cluster the image into `count` colours, take each cluster's closest DMC
// thread (whole catalogue), growing the cluster count until `count` different threads come out. Uses every slot.
export function clusterPalette(colours:(number[]|null)[],labs:(Lab|null)[],catalog:Thread[],catalogLabs:Lab[],method:ColorDistance,count:number,counts?:number[]):Thread[]{
  const hist=colorHistogram(colours,labs,3000,1,counts);
  const nearest=(rgb:number[],lab:Lab)=>{let b=0,d=Infinity;catalog.forEach((t,i)=>{const e=colorDistance(rgb,t.rgb,method,lab,catalogLabs[i]);if(e<d){d=e;b=i;}});return b;};
  let picked:number[]=[];
  for(let k=count;k<=count*4&&picked.length<count;k+=Math.max(1,Math.round(count/4))){
    const centres=weightedKMeans(hist.map(h=>h.lab),hist.map(h=>h.weight),Math.min(k,hist.length));
    const weight=new Map<number,number>();
    centres.forEach(c=>{let h0=0,dh=Infinity;hist.forEach((h,i)=>{const e=(h.lab[0]-c[0])**2+(h.lab[1]-c[1])**2+(h.lab[2]-c[2])**2;if(e<dh){dh=e;h0=i;}});const t=nearest(hist[h0].rgb,hist[h0].lab);weight.set(t,(weight.get(t)??0)+1);});
    picked=[...weight.keys()];
    if(k>=hist.length)break;
  }
  return picked.slice(0,count).map(i=>catalog[i]);
}
// Identity of a palette entry: the same DMC code can appear as a full cross, a half stitch, or inside a blend.
export const threadKey=(t:Thread)=>t.code+(t.half?"/half":"");
export function halfThread(t:Thread):Thread{return {...t,name:`${t.name.replace(/ \(half stitch\)$/,"")} (half stitch)`,half:true};}
// Colour richness (0–1): the grade a stitched photo gets in shop listings, applied before threads are matched.
// OKLab chroma up to +50%, contrast up to +45% around a high pivot (mid-tones and shadows deepen, highlights hold).
// Pale AI artwork otherwise matches pale floss and stitches dull and washed out. 0 = exactly the source colours.
export function enrichColour(rgb:number[],richness:number):number[]{
  const [r,g,b]=rgb.map(toLinear);
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  let L=.2104542553*l+.793617785*m-.0040720468*s;const A=1.9779984951*l-2.428592205*m+.4505937099*s,B=.0259040371*l+.7827717662*m-.808675766*s;
  const pivot=.92;L=Math.max(0,Math.min(1,pivot+(L-pivot)*(1+.45*richness)));
  const k=1+.5*richness,a=A*k,bb=B*k;
  const l2=(L+.3963377774*a+.2158037573*bb)**3,m2=(L-.1055613458*a-.0638541728*bb)**3,s2=(L-.0894841775*a-1.291485548*bb)**3;
  const out=[4.0767416621*l2-3.3077115913*m2+.2309699292*s2,-1.2684380046*l2+2.6097574011*m2-.3413193965*s2,-.0041960863*l2-.7034186147*m2+1.707614701*s2];
  return out.map(v=>Math.max(0,Math.min(255,toSrgb(Math.max(0,Math.min(1,v))))));
}
const toLinear=(v:number)=>{v/=255;return v>0.04045?((v+0.055)/1.055)**2.4:v/12.92;},toSrgb=(v:number)=>Math.round(255*(v>0.0031308?1.055*v**(1/2.4)-0.055:12.92*v));
// One strand of each thread: the eye mixes them as light, so the blend is the average in linear light.
export function blendThread(a:Thread,b:Thread):Thread{
  const rgb=a.rgb.map((v,c)=>toSrgb((toLinear(v)+toLinear(b.rgb[c]))/2));
  return {code:`${a.code}+${b.code}`,name:`${a.name} + ${b.name} (blend, 1 strand each)`,hex:"#"+rgb.map(v=>v.toString(16).padStart(2,"0")).join("").toUpperCase(),rgb,blend:[a.code,b.code]};
}
// Blends of two chosen threads that sit between them (not too alike, not so far apart they read as speckle), added
// greedily while each one still removes 0.5% of the colour error, up to one per thread (baby photo: colour error
// 3.5 → 2.9, smoother from a distance, no extra grain vs the first version's 1% / half). The pair rule (4–22 apart) stays
// as in the first version: wider pairs looked speckled.
// `limit` caps the blends added (the most useful first), keeping the key short.
export function chooseBlends(colours:(number[]|null)[],labs:(Lab|null)[],palette:Thread[],method:ColorDistance,limit=palette.length):Thread[]{
  if(palette.length<2)return [];
  const hist=colorHistogram(colours,labs,1500),H=hist.length;
  const own=palette.map(t=>matchSpace(t.rgb,method));
  const near=(h:number,lab:Lab,rgb:number[])=>colorDistance(hist[h].rgb,rgb,method,hist[h].lab,lab);
  const best=hist.map((_,h)=>Math.min(...palette.map((t,p)=>near(h,own[p],t.rgb))));
  const candidates:Thread[]=[];
  for(let a=0;a<palette.length;a++)for(let b=a+1;b<palette.length;b++){
    const gap=colorDistance(palette[a].rgb,palette[b].rgb,method,own[a],own[b]);
    if(gap>=4&&gap<=22)candidates.push(blendThread(palette[a],palette[b]));
  }
  const candLabs=candidates.map(t=>matchSpace(t.rgb,method)),total=hist.reduce((n,h,i)=>n+h.weight*best[i],0);
  const chosen:Thread[]=[],used=new Set<number>(),max=Math.max(0,Math.min(palette.length,Math.floor(limit)));
  while(chosen.length<max){
    let pick=-1,gain=0;
    for(let c=0;c<candidates.length;c++){
      if(used.has(c))continue;
      let g=0;for(let h=0;h<H;h++){const d=near(h,candLabs[c],candidates[c].rgb);if(d<best[h])g+=hist[h].weight*(best[h]-d);}
      if(g>gain){gain=g;pick=c;}
    }
    if(pick<0||gain<total*.005)break;
    used.add(pick);chosen.push(candidates[pick]);
    for(let h=0;h<H;h++)best[h]=Math.min(best[h],near(h,candLabs[pick],candidates[pick].rgb));
  }
  return chosen;
}
// Works every stitch inside the rectangle as half stitches (or back as full crosses), reusing or adding the matching
// palette entry. Blank squares stay blank.
export function setStitchType(p:Pattern,rect:{x:number;y:number;w:number;h:number},half:boolean):Pattern{
  const palette=[...p.palette],cells=[...p.cells],variant=new Map<number,number>();
  const target=(c:number)=>{
    const t=palette[c];if(Boolean(t.half)===half)return c;
    let v=variant.get(c);if(v!==undefined)return v;
    const wanted:Thread=half?halfThread(t):{...t,name:t.name.replace(/ \(half stitch\)$/,""),half:undefined};
    v=palette.findIndex(o=>threadKey(o)===threadKey(wanted));
    if(v<0)v=palette.push(wanted)-1;
    variant.set(c,v);return v;
  };
  for(let y=Math.max(0,rect.y);y<Math.min(p.height,rect.y+rect.h);y++)for(let x=Math.max(0,rect.x);x<Math.min(p.width,rect.x+rect.w);x++){const i=y*p.width+x;if(cells[i]>=0)cells[i]=target(cells[i]);}
  // Entries no stitch uses any more leave the key.
  const used=[...new Set(cells.filter(c=>c>=0))].sort((a,b)=>a-b),index=new Map(used.map((c,i)=>[c,i]));
  return {...p,cells:cells.map(c=>c<0?-1:index.get(c)!),palette:used.map(c=>palette[c]),testStitched:false};
}
// The DMC threads a stitcher needs: half stitches use the same skein as full ones, blends need both of theirs.
// Floss-key order: blends grouped by the DMC thread they share (841+3779, 841+152, 841+758 …; each blend goes to its
// thread used in the most blends), groups biggest first, then the single threads. `order` sorts inside each part.
// `lead` is the group's thread, to print first ("841+152", not "152+841").
export function groupKeyEntries<T extends {thread:Thread;count:number}>(entries:T[],order:(a:T,b:T)=>number):(T&{lead?:string})[]{
  const uses=new Map<string,number>();
  for(const e of entries)for(const c of e.thread.blend??[])uses.set(c,(uses.get(c)??0)+1);
  const lead=(pair:[string,string])=>{const [a,b]=pair,ua=uses.get(a)!,ub=uses.get(b)!;return ua!==ub?(ua>ub?a:b):a.localeCompare(b,undefined,{numeric:true})<=0?a:b;};
  const groups=new Map<string,(T&{lead?:string})[]>();
  for(const e of entries)if(e.thread.blend){const l=lead(e.thread.blend);groups.set(l,[...(groups.get(l)??[]),{...e,lead:l}]);}
  const total=(g:T[])=>g.reduce((n,e)=>n+e.count,0);
  const blends=[...groups.values()].map(g=>g.sort(order)).sort((a,b)=>total(b)-total(a)||order(a[0],b[0])).flat();
  return [...blends,...entries.filter(e=>!e.thread.blend).sort(order)];
}
export function flossCodes(p:Pick<Pattern,"cells"|"palette">):string[]{
  const used=new Set(p.cells.filter(c=>c>=0)),codes=new Set<string>();
  for(const c of used){const t=p.palette[c];for(const code of t.blend??[t.code])codes.add(code);}
  return [...codes].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
}
export function patternStats(pattern:Pattern) {
  const counts=pattern.palette.map(()=>0);pattern.cells.forEach(c=>{if(c>=0)counts[c]++;});
  let minX=pattern.width,minY=pattern.height,maxX=-1,maxY=-1;
  pattern.cells.forEach((c,i)=>{if(c>=0){const x=i%pattern.width,y=Math.floor(i/pattern.width);minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}});
  const width=maxX<0?0:maxX-minX+1,height=maxY<0?0:maxY-minY+1,over=pattern.pdfSettings?.stitchingOver??1;
  // width/height: the stitched subject's bounds. chartWidth/chartHeight: the requested canvas, padding included.
  const chartWidth=pattern.canvas?.width??pattern.width,chartHeight=pattern.canvas?.height??pattern.height;
  return {counts,total:counts.reduce((a,b)=>a+b,0),usedColors:counts.filter(Boolean).length,width,height,inchesWidth:inchesForStitches(width,pattern.fabricCount,over),inchesHeight:inchesForStitches(height,pattern.fabricCount,over),chartWidth,chartHeight,chartInchesWidth:inchesForStitches(chartWidth,pattern.fabricCount,over),chartInchesHeight:inchesForStitches(chartHeight,pattern.fabricCount,over)};
}
export function isolatedCells(pattern:Pattern):number[] {
  return pattern.cells.flatMap((c,i)=>{if(c<0)return [];const x=i%pattern.width,y=Math.floor(i/pattern.width);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<pattern.width&&yy<pattern.height&&pattern.cells[yy*pattern.width+xx]===c)return [];}return [i];});
}
// Colour changes between stitched neighbours along each row: a proxy for how often the stitcher switches thread.
export function threadChanges(pattern:Pick<Pattern,"width"|"cells">):number {
  let n=0;
  for(let i=1;i<pattern.cells.length;i++)if(i%pattern.width&&pattern.cells[i]>=0&&pattern.cells[i-1]>=0&&pattern.cells[i]!==pattern.cells[i-1])n++;
  return n;
}
// Any real fabric: standard Aida (11–32) and fractional linen/evenweave counts such as 12.6, worked over 1 or 2.
export const isFabricCount=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=6&&n<=40;
// Size-table counts with the project's own count added in order when it isn't a standard one (12.6-count linen).
// `keepLength` drops the largest standard count instead, for tables with a fixed number of rows.
export function fabricCountsWith(counts:readonly number[],own:number,keepLength=false):number[]{
  if(counts.includes(own))return [...counts];
  const all=[...counts,own].sort((a,b)=>a-b);
  return keepLength?all.filter(c=>c===own||c!==Math.max(...counts)):all;
}
export function validatePattern(value:unknown):Pattern {
  if(!value||typeof value!=="object")throw new Error("This isn't a Little Stitch project file.");
  const p=value as Pattern;
  if(p.version!==1||!Number.isInteger(p.width)||p.width<1||p.width>MAX_CHART_WIDTH||!Number.isInteger(p.height)||p.height<1||p.height>MAX_CHART_HEIGHT||!Array.isArray(p.cells)||p.cells.length!==p.width*p.height||!Array.isArray(p.palette)||p.palette.length<1||p.palette.length>SYMBOLS.length)throw new Error("The project has an invalid grid or unsupported version.");
  for(const t of p.palette)if(!t||typeof t.code!=="string"||typeof t.name!=="string"||!/^#[0-9a-f]{6}$/i.test(t.hex)||!Array.isArray(t.rgb)||t.rgb.length!==3||t.rgb.some(v=>!Number.isFinite(v)||v<0||v>255)||(t.half!==undefined&&typeof t.half!=="boolean")||(t.blend!==undefined&&(!Array.isArray(t.blend)||t.blend.length!==2||t.blend.some(c=>typeof c!=="string"))))throw new Error("The project contains an invalid thread colour.");
  if(p.cells.some(c=>!Number.isInteger(c)||c< -1||c>=p.palette.length)||typeof p.title!=="string"||p.title.length>120||!isFabricCount(p.fabricCount)||!Number.isInteger(p.strands)||p.strands<1||p.strands>6||typeof p.notes!=="string"||p.notes.length>3000||typeof p.testStitched!=="boolean")throw new Error("The project contains invalid stitches or settings.");
  if(p.pdfSettings!==undefined)validatePdfSettings(p.pdfSettings);
  const bs=p.backstitch;
  if(bs!==undefined&&(!bs||!Array.isArray(bs.paths)||bs.paths.length>5000||bs.paths.some(q=>!Array.isArray(q)||q.length<4||q.length%2||q.length>20000||q.some((v,i)=>!Number.isInteger(v*2)||v<0||v>(i%2?p.height:p.width)))||!bs.thread||!/^#[0-9a-f]{6}$/i.test(bs.thread.hex)||!Array.isArray(bs.thread.rgb)||typeof bs.thread.code!=="string"||typeof bs.thread.name!=="string"||!Number.isInteger(bs.strands)||bs.strands<1||bs.strands>6||!bs.settings||!["lines","contrast","sensitivity","smoothness","minLength"].every(k=>Number.isFinite(bs.settings[k as keyof typeof bs.settings]))))throw new Error("The project has invalid backstitch lines.");
  const c=p.canvas;
  if(c!==undefined&&(!c||![c.left,c.top,c.width,c.height].every(Number.isInteger)||c.left<0||c.top<0||c.width<1||c.height<1||c.left+c.width>p.width||c.top+c.height>p.height))throw new Error("The project has an invalid canvas.");
  return {...p,palette:p.palette.map(t=>({...t,rgb:[...t.rgb]})),cells:[...p.cells],...(c?{canvas:{...c}}:{}),...(bs?{backstitch:{...bs,thread:{...bs.thread,rgb:[...bs.thread.rgb]},paths:bs.paths.map(q=>[...q]),settings:{...bs.settings}}}:{})};
}
export function safeFilename(title:string) {return title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,70)||"cross-stitch-pattern";}
// Blank stitches around the design, so its edges are easy to reach and extend. The chart grows by up to `n` on every
// side, within the chart limit (the largest canvas plus an edit margin); trimming removes every empty row and column at the edges.
export const MAX_CHART_WIDTH=MAX_WIDTH+20,MAX_CHART_HEIGHT=MAX_HEIGHT+20;
export function designBounds(p:Pick<Pattern,"width"|"height"|"cells">) {
  let left=p.width,top=p.height,right=-1,bottom=-1;
  p.cells.forEach((c,i)=>{if(c<0)return;const x=i%p.width,y=Math.floor(i/p.width);if(x<left)left=x;if(x>right)right=x;if(y<top)top=y;if(y>bottom)bottom=y;});
  return right<0?null:{left,top,right,bottom};
}
export function padPattern(p:Pattern,n:number):Pattern {
  const px=Math.max(0,Math.min(n,Math.floor((MAX_CHART_WIDTH-p.width)/2))),py=Math.max(0,Math.min(n,Math.floor((MAX_CHART_HEIGHT-p.height)/2)));
  const width=p.width+px*2,height=p.height+py*2,cells=new Array<number>(width*height).fill(-1);
  for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++)cells[(y+py)*width+x+px]=p.cells[y*p.width+x];
  return {...p,width,height,cells,...(p.canvas?{canvas:{...p.canvas,left:p.canvas.left+px,top:p.canvas.top+py}}:{}),...(p.backstitch?{backstitch:shiftBackstitch(p.backstitch,px,py)}:{})};
}
// Trims empty edges, but never inside the requested canvas: deliberate unstitched padding stays in exports.
export function trimPattern(p:Pattern):Pattern {
  // Backstitch counts as design: lettering worked only in backstitch must not be trimmed away.
  const s=designBounds(p),l=backstitchBounds(p.backstitch),d=s&&l?{left:Math.min(s.left,l.left),top:Math.min(s.top,l.top),right:Math.max(s.right,l.right),bottom:Math.max(s.bottom,l.bottom)}:s??l;if(!d)return p;
  const c=p.canvas,b=c?{left:Math.min(d.left,c.left),top:Math.min(d.top,c.top),right:Math.max(d.right,c.left+c.width-1),bottom:Math.max(d.bottom,c.top+c.height-1)}:d;
  const width=b.right-b.left+1,height=b.bottom-b.top+1,cells:number[]=[];
  for(let y=b.top;y<=b.bottom;y++)for(let x=b.left;x<=b.right;x++)cells.push(p.cells[y*p.width+x]);
  return {...p,width,height,cells,...(c?{canvas:{...c,left:c.left-b.left,top:c.top-b.top}}:{}),...(p.backstitch?{backstitch:shiftBackstitch(p.backstitch,-b.left,-b.top)}:{})};
}
// Resizes a chart to a new stitch size without going back to the image, so manual edits survive. Each new square takes
// the most common thread (or blank) of the squares it covers, so only the chart's own threads appear. With a fixed
// height the design keeps its proportions ("fit": centred, "fill": cropped at cropX/cropY) unless fit is "stretch".
export function resizePattern(p:Pattern,width:number,height?:number,s:Pick<ConversionSettings,"fit"|"cropX"|"cropY">={}):Pattern{
  const t=trimPattern(p),H=height??Math.max(1,Math.round(width*t.height/t.width));
  let sx=width/t.width,sy=H/t.height;
  if(height!==undefined&&s.fit!=="stretch"){const k=s.fit==="fill"?Math.max(sx,sy):Math.min(sx,sy);sx=sy=k;}
  const fill=height!==undefined&&s.fit==="fill",ox=(width-t.width*sx)*(fill?s.cropX??.5:.5),oy=(H-t.height*sy)*(fill?s.cropY??.5:.5);
  const cells=new Array<number>(width*H).fill(-1),counts=new Map<number,number>();
  for(let y=0;y<H;y++)for(let x=0;x<width;x++){
    const x0=(x-ox)/sx,x1=(x+1-ox)/sx,y0=(y-oy)/sy,y1=(y+1-oy)/sy;
    if(x1<=0||y1<=0||x0>=t.width||y0>=t.height)continue;
    counts.clear();
    for(let v=Math.max(0,Math.floor(y0));v<Math.min(t.height,Math.max(Math.floor(y0)+1,Math.ceil(y1)));v++)
      for(let u=Math.max(0,Math.floor(x0));u<Math.min(t.width,Math.max(Math.floor(x0)+1,Math.ceil(x1)));u++){const c=t.cells[v*t.width+u];counts.set(c,(counts.get(c)??0)+1);}
    let best=-1,most=0;for(const [c,n] of counts)if(n>most){most=n;best=c;}
    cells[y*width+x]=best;
  }
  // Threads that no longer cover any square leave the key.
  const used=[...new Set(cells.filter(c=>c>=0))].sort((a,b)=>a-b),index=new Map(used.map((c,i)=>[c,i]));
  const backstitch=t.backstitch&&{...t.backstitch,paths:t.backstitch.paths.map(q=>holeSteps(q.map((v,i)=>i%2?oy+v*sy:ox+v*sx))).filter(q=>q.length>=4)};
  return {...p,width,height:H,cells:cells.map(c=>c<0?-1:index.get(c)!),palette:used.map(c=>t.palette[c]),testStitched:false,canvas:{left:0,top:0,width,height:H},...(backstitch?{backstitch}:{})};
}
// The editor keeps at least this many blank stitches on every side of the design; exports trim them off again.
export const EDIT_MARGIN=10;
export function withEditMargin(p:Pattern):Pattern {
  const b=designBounds(p);if(!b)return p;
  const margin=Math.min(b.left,b.top,p.width-1-b.right,p.height-1-b.bottom);
  return margin>=EDIT_MARGIN?p:padPattern(p,EDIT_MARGIN-margin);
}

// Light, near-grey pixels connected to the image edge are backdrop: plain white, or the grey-and-white checkerboard
// Gemini sometimes paints when asked for transparency. A flood fill from the edges keeps white inside the design.
export function cutBackdrop(data: Uint8ClampedArray, width: number, height: number) {
  const backdrop = (i: number) => { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; return Math.min(r, g, b) > 185 && Math.max(r, g, b) - Math.min(r, g, b) < 16; };
  const seen = new Uint8Array(width * height), queue: number[] = [];
  const add = (i: number) => { if (!seen[i] && backdrop(i)) { seen[i] = 1; queue.push(i); } };
  for (let x = 0; x < width; x++) { add(x); add((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { add(y * width); add(y * width + width - 1); }
  for (let n = 0; n < queue.length; n++) {
    const i = queue[n], x = i % width;
    data[i * 4 + 3] = 0;
    if (x > 0) add(i - 1); if (x + 1 < width) add(i + 1); if (i >= width) add(i - width); if (i + width < width * height) add(i + width);
  }
  return unmixBackground(data, width, height, [255, 255, 255]);
}

// A design that fills its whole rectangle (a photo portrait, a full scene) cut to a centred circle: the hoop mockup and
// the PDF's circular hoop page. Designs with their own outline (under 85% of their box stitched) or under 20 stitches
// across come back unchanged.
export function hoopCrop(p: Pattern): Pattern {
  let left = p.width, top = p.height, right = -1, bottom = -1, filled = 0;
  p.cells.forEach((c, i) => { if (c < 0) return; const x = i % p.width, y = Math.floor(i / p.width); left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); filled++; });
  const bw = right - left + 1, bh = bottom - top + 1;
  // Too small to read as a circle (under 20 stitches across), or a design with its own outline: left as it is.
  if (right < 0 || Math.min(bw, bh) < 20 || filled < bw * bh * 0.85) return p;
  const s = Math.min(bw, bh), x0 = left + Math.floor((bw - s) / 2), y0 = top + Math.floor((bh - s) / 2), r = s / 2;
  const cells = Array.from({ length: s * s }, (_, i) => Math.hypot((i % s) + 0.5 - r, Math.floor(i / s) + 0.5 - r) <= r ? p.cells[(y0 + Math.floor(i / s)) * p.width + x0 + (i % s)] : -1);
  return { ...p, width: s, height: s, cells, canvas: undefined, ...(p.backstitch ? { backstitch: shiftBackstitch(p.backstitch, -x0, -y0, s, s) } : {}) };
}

// Stitches across the smallest circle around the chart centre that holds every stitch (corners included): the size a
// round hoop must show. A full rectangle gives its diagonal; a circle cut by hoopCrop gives about its width.
export function hoopSpan(p: Pattern): number {
  let far = 0;
  p.cells.forEach((c, i) => {
    if (c < 0) return;
    const dx = Math.max(Math.abs(i % p.width - p.width / 2), Math.abs(i % p.width + 1 - p.width / 2));
    const dy = Math.max(Math.abs(Math.floor(i / p.width) - p.height / 2), Math.abs(Math.floor(i / p.width) + 1 - p.height / 2));
    far = Math.max(far, Math.hypot(dx, dy));
  });
  return far * 2;
}

// Publish rules (editor canvas and every PDF): at most this many colours, each with at least MIN_COLOR_STITCHES.
// 45 = the single-character Pattern Keeper symbols in pdf-symbols.ts, so every colour keeps a one-glyph symbol.
export const MAX_PATTERN_COLORS = 45, MIN_COLOR_STITCHES = 30;
// Opt-in cleanup (the editor's "Merge rare colours" button): every stitch of a thread used fewer than `min` times takes
// the closest thread that stays (same stitch type preferred), so the buyer doesn't buy a skein for a handful of stitches.
// Returns new cells only; the palette is unchanged, so undo and the active colour keep working.
export function mergeRareColors(p: Pattern, min: number, method: ColorDistance = "oklab"): { cells: number[]; merged: { from: string; to: string; stitches: number }[] } {
  const counts = p.palette.map(() => 0);
  p.cells.forEach(c => { if (c >= 0) counts[c]++; });
  const keep = p.palette.flatMap((_, i) => counts[i] >= min ? [i] : []), target = p.palette.map((_, i) => i), merged: { from: string; to: string; stitches: number }[] = [];
  if (!keep.length) return { cells: p.cells, merged };
  p.palette.forEach((t, i) => {
    if (!counts[i] || counts[i] >= min) return;
    const same = keep.filter(k => !!p.palette[k].half === !!t.half), pool = same.length ? same : keep;
    target[i] = pool.reduce((best, k) => colorDistance(t.rgb, p.palette[k].rgb, method) < colorDistance(t.rgb, p.palette[best].rgb, method) ? k : best);
    merged.push({ from: t.code, to: p.palette[target[i]].code, stitches: counts[i] });
  });
  return { cells: p.cells.map(c => c < 0 ? c : target[c]), merged };
}

// Restores catalogue DMC names on saved patterns (e.g. an old misspelt "…Darkark"). Colours and stitches are untouched.
export function restoreDmcNames(p: Pattern): Pattern {
  return { ...p, palette: p.palette.map(t => {
    const dmc = !t.blend && DMC.find(d => d.code === t.code);
    return dmc ? { ...t, name: t.half ? `${dmc.name} (half stitch)` : dmc.name } : t;
  }) };
}
