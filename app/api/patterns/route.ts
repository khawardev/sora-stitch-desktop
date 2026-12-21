import { guarded } from "@/lib/api-guard";
import { apiError, readBody } from "@/lib/openai-server";
import { requireActor } from "@/lib/request-context";
import { listPatterns, savePattern } from "@/lib/saved-patterns";
export const runtime = "nodejs";

const UUID = /^[0-9a-f-]{36}$/;

// GET: the user's saved patterns (summaries). POST { pattern, id? }: save a new pattern, or update one of theirs.
async function handleGET() {
  return Response.json({ patterns: await listPatterns(requireActor()) }, { headers: { "Cache-Control": "no-store" } });
}
async function handlePOST(request: Request) {
  try {
    const body = await readBody(request, 4_000_000);
    const id = typeof body.id === "string" && UUID.test(body.id) ? body.id : undefined;
    const saved = await savePattern(requireActor(), body.pattern, id);
    if (!saved) return Response.json({ error: "That pattern no longer exists. Save it as a new one." }, { status: 404 });
    return Response.json({ pattern: saved });
  } catch (error) { return apiError(error); }
}
export const GET = guarded(handleGET);
export const POST = guarded(handlePOST);
