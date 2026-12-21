import { MAX_INSPIRATIONS, normalizeShots, PLAN_INSTRUCTIONS, PLAN_SCHEMA, planRequest, validateBundleBrief } from "@/lib/bundle-prompt";
import { dataImage } from "@/lib/openai-server";
import { apiError, readBody, structuredResponse, visionModel } from "@/lib/openai-server";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 120;

// Plans one distinct shot per requested bundle image from the contact sheet and any inspiration images.
async function handlePOST(request: Request) {
  try {
    const body = await readBody(request, 8_000_000);
    const brief = validateBundleBrief(body), sheet = dataImage(body.sheet, "designs");
    const inspirations = (Array.isArray(body.inspirations) ? body.inspirations : []).slice(0, MAX_INSPIRATIONS).map(i => dataImage(i, "inspiration"));
    const images = [sheet, ...inspirations].map(image => ({ type: "input_image", image_url: image.url, detail: "high" }));
    const input = [{ role: "user", content: [...images, { type: "input_text", text: planRequest(brief, inspirations.length) }] }];
    const result = await structuredResponse(visionModel(), input, "bundle_plan", PLAN_SCHEMA, PLAN_INSTRUCTIONS, 110000, request.signal);
    return Response.json({ shots: normalizeShots(result, brief.count) });
  } catch (error) { return apiError(error); }
}
export const POST = guarded(handlePOST, { feature: "text" });
