import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { dataPath } from "./local-data";

// Desktop app: stored files live on this computer (<data folder>/files) and app/api/files serves them. Same
// put/list/del surface the web app had on Cloudflare R2, so template-store and the MCP server work unchanged.
// APP: files the app keeps (mockup templates). TEMP: per-use outputs. LEGACY_TEMP: kept for the shared API.
export const APP = "app/", TEMP = "temp/", LEGACY_TEMP = "sorastitch/";
const ROOT = dataPath("files");
export const storageReady = () => true;
// Browsers never upload straight to storage here: images go inline in the request body (lib/api-client.ts).
export const browserStorage = () => false;

// The app's own server address (Electron sets SORA_ORIGIN; `next dev` runs on 3002).
const origin = () => (process.env.SORA_ORIGIN || `http://127.0.0.1:${process.env.PORT || 3002}`).replace(/\/+$/, "");
const encode = (key: string) => key.split("/").map(encodeURIComponent).join("/");
export const urlOf = (pathname: string) => `${origin()}/api/files/${encode(pathname)}`;
// A stored file's URL (or its pathname) → its pathname; anything outside storage is refused.
export function pathOf(urlOrPath: string) {
  const base = `${origin()}/api/files/`;
  const p = urlOrPath.startsWith(base) ? decodeURIComponent(urlOrPath.slice(base.length)) : urlOrPath;
  if (/^https?:\/\//i.test(p) || !p || p.split(/[/\\]/).includes("..")) throw new Error(`"${urlOrPath}" is not a stored file.`);
  return p;
}
// The file on disk for a pathname, never outside the storage folder.
export function filePath(urlOrPath: string) {
  const file = path.join(ROOT, ...pathOf(urlOrPath).split("/"));
  if (!file.startsWith(ROOT + path.sep)) throw new Error(`"${urlOrPath}" is not a stored file.`);
  return file;
}

export const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml", pdf: "application/pdf", mp4: "video/mp4", zip: "application/zip", json: "application/json", csv: "text/csv", txt: "text/plain", jef: "application/octet-stream" };

// Adds a random suffix before the extension, like the R2 version, so a rewritten file gets a new URL.
export async function put(pathname: string, data: Buffer | Uint8Array | string | Readable, _options: { contentType?: string; contentLength?: number } = {}) {
  const key = pathname.replace(/(\.[^./]+)?$/, ext => `-${randomUUID().slice(0, 12)}${ext}`);
  const file = filePath(key);
  await mkdir(path.dirname(file), { recursive: true });
  if (data instanceof Readable) await pipeline(data, createWriteStream(file));
  else await writeFile(file, data);
  return { pathname: key, url: urlOf(key) };
}

export async function list(options: { prefix?: string; cursor?: string } = {}) {
  const prefix = options.prefix ?? "";
  const entries = await readdir(ROOT, { recursive: true, withFileTypes: true }).catch(() => []);
  const blobs = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    const full = path.join(e.parentPath, e.name);
    const key = path.relative(ROOT, full).split(path.sep).join("/"); // "/" keys on Windows too
    if (!key.startsWith(prefix)) continue;
    const s = await stat(full);
    blobs.push({ pathname: key, url: urlOf(key), size: s.size, uploadedAt: s.mtime });
  }
  return { blobs, hasMore: false, cursor: undefined as string | undefined };
}

export const listAll = async (prefix = "") => (await list({ prefix })).blobs;

// Takes URLs or pathnames.
export async function del(urlsOrPaths: string | string[]) {
  const keys = [urlsOrPaths].flat().map(pathOf);
  await Promise.all(keys.map(k => rm(filePath(k), { force: true })));
  return keys;
}

// The web app's direct-to-R2 uploads; /api/upload never gets here because browserStorage() is false.
export const UPLOAD_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
export async function uploadUrl(_contentType: string, _size: number): Promise<{ uploadUrl: string; url: string }> {
  throw new Error("Uploads go inline in the desktop app.");
}
export const inlineUploads = async (value: unknown, _limit: number): Promise<unknown> => value;

// Generated files go straight back to the page as bytes.
export async function fileResponse(bytes: Uint8Array, contentType: string, { headers = {} }: { inProcess?: boolean; headers?: Record<string, string> } = {}) {
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": contentType, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });
}
