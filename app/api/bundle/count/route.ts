import { apiError, dataImage, readBody, structuredResponse, visionModel } from "@/lib/openai-server";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 60;

// How many designs a bundle's cover photo shows, for its heading while the bundle has no designs.
const INSTRUCTIONS = "Count the separate finished needlework pieces (hoops, frames or tiles, each with its own design) in this photo, row by row. Count a piece cut off by the photo's edge. Ignore props. Return 0 if there are none.";
const schema = { type: "object", additionalProperties: false, required: ["count"], properties: { count: { type: "integer" } } };
async function handlePOST(request: Request) {
  try {
    const image = dataImage((await readBody(request, 1_500_000)).image, "cover photo");
    const result = await structuredResponse(visionModel(), [{ role: "user", content: [{ type: "input_image", image_url: image.url, detail: "high" }] }], "design_count", schema, INSTRUCTIONS, 60000);
    return Response.json({ count: Math.max(0, Math.min(999, Math.round(Number(result?.count) || 0))) });
  } catch (error) { return apiError(error); }
}
export const POST = guarded(handlePOST, { feature: "text" });
