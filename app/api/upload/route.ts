import { apiError, readBody } from "@/lib/openai-server";
import { browserStorage, UPLOAD_TYPES, uploadUrl } from "@/lib/storage";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 10;
const MAX_BYTES = 15_000_000;

// POST { type, size } → { uploadUrl, url }: the browser PUTs the file to uploadUrl (R2), then sends `url` in place of
// the data URL (lib/api-client.ts). 503 until R2_BROWSER_ACCESS=1, and the browser sends the file inline as before.
async function handlePOST(request: Request) {
  try {
    const body = await readBody(request), type = String(body.type), size = Number(body.size);
    if (!UPLOAD_TYPES[type] || !Number.isInteger(size) || size < 1 || size > MAX_BYTES) throw new Error("Upload a JPG, PNG, WebP or PDF of at most 15 MB.");
    if (!browserStorage()) return Response.json({ error: "Uploads are not set up." }, { status: 503 });
    return Response.json(await uploadUrl(type, size), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
export const POST = guarded(handlePOST);
