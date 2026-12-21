import { apiError, readBody } from "@/lib/openai-server";
import { detectAreas } from "@/lib/template-store";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 120;

// Auto setup for the upload flow: the suggested overlay, subject and crops for a background (data URL); saves nothing.
async function handlePOST(request: Request) {
  try {
    const body = await readBody(request, 4_400_000);
    const match = typeof body.image === "string" ? /^data:image\/[a-z+]+;base64,([a-z0-9+/=]+)$/i.exec(body.image) : null;
    if (!match) throw new Error("Upload a background image.");
    // The stored-size background bytes stay on the server (undefined is dropped from the JSON).
    return Response.json({ ...await detectAreas(Buffer.from(match[1], "base64"), { kind: body.kind === "embroidery" ? "embroidery" : "cross-stitch" }), image: undefined });
  } catch (error) { return apiError(error); }
}
export const POST = guarded(handlePOST, { feature: "text" });
