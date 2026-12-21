// Browser side of the R2 offload (app/api/upload, lib/storage.ts). Data URLs over INLINE_MAX in a JSON body are
// PUT straight to R2 and replaced by their URL, so big images never pass through a Vercel function (Fast Origin
// Transfer); the server swaps them back before the route sees the body. Without R2 they are sent inline as before.
const INLINE_MAX = 200_000;
// The same image is often sent again (bundle sheets, hoop references): reuse its upload. R2 keeps it for a day.
const uploaded = new Map<string, Promise<string>>();

async function upload(dataUrl: string) {
  const blob = await (await fetch(dataUrl)).blob();
  const sign = await fetch("/api/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: blob.type, size: blob.size }) });
  if (!sign.ok) return dataUrl;
  const { uploadUrl, url } = await sign.json();
  const put = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": blob.type }, body: blob }).catch(() => null);
  return put?.ok ? url as string : dataUrl;
}
async function offload(value: unknown): Promise<unknown> {
  if (typeof value === "string") {
    if (value.length <= INLINE_MAX || !/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,/.test(value)) return value;
    if (!uploaded.has(value)) {
      if (uploaded.size > 50) uploaded.delete(uploaded.keys().next().value!);
      const attempt = upload(value);
      uploaded.set(value, attempt);
      attempt.then(url => { if (url === value) uploaded.delete(value); }, () => uploaded.delete(value));
    }
    return uploaded.get(value)!.catch(() => value);
  }
  if (Array.isArray(value)) return Promise.all(value.map(offload));
  if (value && typeof value === "object") return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await offload(v)])));
  return value;
}
// Use in place of JSON.stringify for request bodies that can carry images. Browser only: the MCP server runs these
// helpers in Node, where /api calls are in-process and never cross the CDN.
export const jsonBody = async (body: unknown) => JSON.stringify(typeof window === "undefined" ? body : await offload(body));

// Image routes answer browsers with { url } (the result stored on R2) instead of the bytes; this reads either form.
// In Node (MCP, in-process) a JSON answer is the agent-image task, passed on untouched.
export async function resultBlob(response: Response): Promise<Blob> {
  if (typeof window === "undefined" || !response.headers.get("Content-Type")?.includes("application/json")) return response.blob();
  const { url } = await response.json();
  const file = await fetch(url);
  if (!file.ok) throw new Error("The result could not be downloaded. Please retry.");
  return file.blob();
}
