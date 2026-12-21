import { apiError, readBody } from "@/lib/openai-server";
import { pickTemplates } from "@/lib/template-store";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 30;

// Random templates for a batch of designs (one each), never repeating within the last 10 picks while another is free.
async function handlePOST(request: Request) {
  try {
    const body = await readBody(request);
    const count = Math.round(Number(body.count));
    if (!(count >= 1 && count <= 100)) throw new Error("Pick between 1 and 100 templates.");
    const ids = Array.isArray(body.templateIds) ? body.templateIds.filter((id): id is string => typeof id === "string") : undefined;
    return Response.json({ templates: await pickTemplates(count, ids, body.kind === "embroidery" ? "embroidery" : "cross-stitch") });
  } catch (error) { return apiError(error); }
}
export const POST = guarded(handlePOST);
