import { MAX_SET, MIN_SET, normalizeSetPlan, SET_SCHEMA, setRequest } from "@/lib/bundle-designs";
import { brief, validateIdeaSettings } from "@/lib/idea-catalog";
import { apiError, readBody, structured } from "@/lib/openai-server";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 300;

// Plans a matching set of mini designs for one bundle: the shared look, a name, and a title and scene per design.
async function handlePOST(request: Request) {
  try {
    const body = await readBody(request);
    const settings = validateIdeaSettings(body.settings);
    const count = Number(body.count);
    if (!Number.isInteger(count) || count < MIN_SET || count > MAX_SET) throw new Error(`Choose ${MIN_SET} to ${MAX_SET} designs.`);
    const idea = typeof body.idea === "string" ? body.idea.replace(/\s+/g, " ").trim().slice(0, 600) : "";
    const avoid = Array.isArray(body.avoid) ? body.avoid.filter((t): t is string => typeof t === "string").map(t => t.slice(0, 120)) : [];
    const result = await structured(`${brief(settings)}\n${setRequest(count, idea, avoid)}`, "bundle_set", SET_SCHEMA);
    return Response.json(normalizeSetPlan(result, count));
  } catch (error) { return apiError(error); }
}
export const POST = guarded(handlePOST, { feature: "text" });
