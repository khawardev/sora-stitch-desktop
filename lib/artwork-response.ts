import sharp from "sharp";
import { fileResponse } from "./storage";
// 1024px PNG, stored on R2 (or sent as bytes without R2, then kept below Vercel's response limit).
// compressionLevel 6 (sharp's default): level 9 costs much more CPU for a few percent smaller files.
export async function artworkPngResponse(png: Buffer, id: string): Promise<Response> {
  let output = await sharp(png).resize({width:1024,height:1024,fit:"inside",withoutEnlargement:true}).png({compressionLevel:6}).toBuffer();
  if (output.byteLength > 4_000_000) output = await sharp(output).resize({width:768,height:768,fit:"inside"}).png({compressionLevel:6}).toBuffer();
  return fileResponse(output, "image/png", { headers: { "X-Artwork-Id": id } });
}
