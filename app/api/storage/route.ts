import { apiError, readBody } from "@/lib/openai-server";
import { checkOrigin } from "@/lib/request-origin";
import { del, listAll } from "@/lib/storage";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 60;

// Cloudflare R2 files. GET ?prefix= lists them (newest first); DELETE { files?: string[] (URLs or pathnames), prefix?: string }.
// Templates have their own DELETE in /api/templates, which keeps their files consistent.
async function handleGET(request: Request) {
  try {
    const files = (await listAll(new URL(request.url).searchParams.get("prefix") ?? "")).sort((a, b) => +b.uploadedAt - +a.uploadedAt);
    return Response.json({ files }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
async function handleDELETE(request: Request) {
  try {
    checkOrigin(request);
    const body = await readBody(request);
    const files = Array.isArray(body.files) ? body.files.filter((f: unknown): f is string => typeof f === "string") : [];
    const prefix = typeof body.prefix === "string" && body.prefix ? body.prefix : "";
    const keys = [...files, ...(prefix ? (await listAll(prefix)).map(f => f.pathname) : [])];
    if (!keys.length) throw new Error("Give files or a prefix that matches stored files.");
    return Response.json({ deleted: await del(keys) });
  } catch (error) { return apiError(error); }
}
export const GET = guarded(handleGET, { admin: true });
export const DELETE = guarded(handleDELETE, { admin: true });
