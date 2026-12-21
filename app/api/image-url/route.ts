import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import sharp from "sharp";
import { apiError, readBody } from "@/lib/openai-server";
import { inProcess } from "@/lib/request-origin";
import { fileResponse } from "@/lib/storage";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 30;
const MAX_BYTES = 15 * 1024 * 1024;

// Loads an inspiration image from a URL on the server, because most image hosts block browser (CORS) requests.
// Only public http(s) addresses are fetched, every redirect is checked again, and the result is re-encoded as a JPEG.
// With `pdf: true` (the bundle page) a PDF link is also accepted and returned unchanged.
function privateAddress(ip: string) {
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
}
async function checkUrl(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("Enter a full image URL starting with https://"); }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only http and https image links can be loaded.");
  if (url.username || url.password) throw new Error("Links with passwords are not supported.");
  // Etsy pages block server requests; their images live on i.etsystatic.com.
  if (/(^|\.)etsy\.com$/i.test(url.hostname)) throw new Error("That is an Etsy page, not an image. Use the SoraStitch Etsy Grabber extension to copy the listing's image links.");
  const addresses = await lookup(url.hostname, { all: true }).catch(() => { throw new Error("That website could not be found."); });
  if (!addresses.length || addresses.some(a => privateAddress(a.address))) throw new Error("Only public image links can be loaded.");
  return url;
}
async function handlePOST(request: Request) {
  try {
    const body = await readBody(request);
    if (typeof body.url !== "string" || body.url.length > 2048) throw new Error("Enter an image URL.");
    let url = await checkUrl(body.url.trim()), response: Response | undefined;
    for (let hop = 0; hop < 4; hop++) {
      response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20000), headers: { Accept: body.pdf === true ? "image/*,application/pdf" : "image/*" } });
      const next = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !next) break;
      url = await checkUrl(new URL(next, url).href);
      response = undefined;
    }
    if (!response) throw new Error("That link redirects too many times.");
    if (!response.ok) throw new Error(`The image could not be loaded (${response.status}).`);
    if (Number(response.headers.get("content-length")) > MAX_BYTES) throw new Error("The file is over 15 MB.");
    // Read with a running size limit, since content-length can be missing or wrong.
    const reader = response.body?.getReader(), chunks: Uint8Array[] = [];
    let size = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error("The file is over 15 MB."); }
      chunks.push(value);
    }
    const file = Buffer.concat(chunks);
    if (body.pdf === true && file.subarray(0, 5).toString("latin1") === "%PDF-") {
      return await fileResponse(file, "application/pdf", { inProcess: inProcess(request) });
    }
    // keepAlpha (the MCP converting artwork): lossless WebP at the converter's 1600px, so transparency and crisp edges
    // survive; flattening onto white would add a backdrop and a white edge ring to the stitches.
    if (body.keepAlpha === true) {
      const webp = await sharp(file, { limitInputPixels: 60_000_000 }).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ lossless: true }).toBuffer()
        .catch(() => { throw new Error("That link is not a supported image. Use a direct link to a PNG, JPG, WebP or AVIF file."); });
      return await fileResponse(webp, "image/webp", { inProcess: inProcess(request) });
    }
    const jpeg = await sharp(file, { limitInputPixels: 60_000_000 }).rotate().resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toBuffer()
      .catch(() => { throw new Error(`That link is not a supported image. Use a direct link to a PNG, JPG, WebP or AVIF${body.pdf === true ? " image or a PDF" : ""} file.`); });
    return await fileResponse(jpeg, "image/jpeg", { inProcess: inProcess(request) });
  } catch (error) { return apiError(error); }
}
export const POST = guarded(handlePOST);
