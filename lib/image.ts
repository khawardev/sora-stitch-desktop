import type { PixelBuffer } from "./types";
import { zipFiles, type ZipEntry } from "./zip";

export async function loadImage(source:string):Promise<PixelBuffer> {
  const image=new Image();image.decoding="async";
  await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error("This image could not be opened. Try a PNG, JPG, WebP or AVIF file."));image.src=source;});
  if(!image.naturalWidth||image.naturalWidth*image.naturalHeight>60_000_000)throw new Error("This image is too large. Resize it to under 60 megapixels first.");
  const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
  const width=Math.max(1,Math.round(image.naturalWidth*scale)),height=Math.max(1,Math.round(image.naturalHeight*scale));
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  // Browsers apply EXIF orientation to <img> by default (image-orientation: from-image) and convert embedded colour
  // profiles when drawing into an sRGB canvas, so pixels arrive upright and in sRGB. The canvas resamples on
  // premultiplied alpha, so transparent edges don't leave dark fringes; "high" picks the browser's best filter
  // (Lanczos-class/mipmapped in Chromium). Stitch cells are then area-averaged from this buffer in convertPixels.
  const context=canvas.getContext("2d",{willReadFrequently:true,colorSpace:"srgb"});if(!context)throw new Error("Your browser doesn't support the image editor.");
  context.imageSmoothingEnabled=true;context.imageSmoothingQuality="high";
  context.drawImage(image,0,0,width,height);
  return {width,height,data:context.getImageData(0,0,width,height,{colorSpace:"srgb"}).data};
}
export function readFile(file:File):Promise<string> {
  // Some systems report AVIF files with an empty type, so the extension also counts.
  if(!["image/png","image/jpeg","image/webp","image/avif"].includes(file.type)&&!/\.avif$/i.test(file.name))return Promise.reject(new Error("Choose a PNG, JPG, WebP or AVIF image."));
  if(file.size>15*1024*1024)return Promise.reject(new Error("This file is over 15 MB. Resize it or choose a smaller image."));
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error("The file couldn't be read. Please try again."));reader.readAsDataURL(file.type?file:new Blob([file],{type:"image/avif"}));});
}
// Tells the user a file was saved. Loaded on demand: this file has no other UI.
export function announceDownload(filename:string) {
  // Desktop app only: a web page can't open a folder.
  const folder=(window as {sora?:{downloads?:{open:()=>Promise<string>}}}).sora?.downloads;
  void import("@/components/ui/toast").then(({toast})=>toast({message:"Downloaded",description:filename,action:folder&&{label:"Open",run:()=>void folder.open()}}));
}
export function downloadBlob(blob:Blob,filename:string) {
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30_000);announceDownload(filename);
}
// Several files as one folder in today's downloads folder. A web page can't write a folder, so outside the desktop app they
// come as one zip. Returns the name it was saved under.
export async function downloadFolder(files:ZipEntry[],name:string):Promise<string> {
  const downloads=(window as {sora?:{downloads?:{saveFolder?:(name:string,files:ZipEntry[])=>Promise<string>}}}).sora?.downloads;
  if(!downloads?.saveFolder){downloadBlob(zipFiles(files),`${name}.zip`);return `${name}.zip`;}
  // Files that all sit in one folder don't need it inside the new one.
  const top=files[0]?.name.split("/")[0]+"/",inner=files.every(f=>f.name.startsWith(top))?files.map(f=>({...f,name:f.name.slice(top.length)})):files;
  try{const saved=await downloads.saveFolder(name,inner);announceDownload(saved);return saved;}
  catch(e){
    void import("@/components/ui/toast").then(({toast})=>toast({message:"The folder could not be saved",description:"Check the free space and the folder in Settings → Downloads.",state:"error"}));
    throw e;
  }
}
// A downscaled JPEG data URL: small enough to send for analysis or keep in browser storage as a thumbnail.
export async function jpegDataUrl(source:string,maxSide:number,quality=.85):Promise<string> {
  const image=new Image();image.decoding="async";
  await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error("This image could not be opened. Try a PNG, JPG, WebP or AVIF file."));image.src=source;});
  const scale=Math.min(1,maxSide/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const context=canvas.getContext("2d");if(!context)throw new Error("Your browser doesn't support the image editor.");
  // Transparent areas become white rather than black in the JPEG.
  context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas.toDataURL("image/jpeg",quality);
}
