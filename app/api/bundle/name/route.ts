import { NAME_INSTRUCTIONS, NAME_SCHEMA, nameRequest, validateBundleBrief } from "@/lib/bundle-prompt";
import { apiError, readBody, structured } from "@/lib/openai-server";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 60;

// Suggests a bundle name from the design titles, with the cheap text model.
async function handlePOST(request: Request) {
  try {
    const brief = validateBundleBrief(await readBody(request));
    const result = await structured(nameRequest(brief), "bundle_name", NAME_SCHEMA, NAME_INSTRUCTIONS);
    const name = String(result?.name ?? "").replace(/["|]/g, "").replace(/\s+/g, " ").trim().slice(0, 140);
    if (!name) throw new Error("No name was returned. Try again.");
    return Response.json({ name });
  } catch (error) { return apiError(error); }
}
export const POST = guarded(handlePOST, { feature: "text" });
