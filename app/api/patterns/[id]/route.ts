import { guarded } from "@/lib/api-guard";
import { apiError } from "@/lib/openai-server";
import { checkOrigin } from "@/lib/request-origin";
import { requireActor } from "@/lib/request-context";
import { deletePattern, getPattern } from "@/lib/saved-patterns";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/;
const notFound = () => Response.json({ error: "Pattern not found." }, { status: 404 });

// GET: one saved pattern with its full chart. DELETE: remove it. Both only for the pattern's owner.
async function handleGET(_request: Request, { params }: Context) {
  const { id } = await params;
  const row = UUID.test(id) ? await getPattern(requireActor(), id) : null;
  return row ? Response.json({ pattern: row }, { headers: { "Cache-Control": "no-store" } }) : notFound();
}
async function handleDELETE(request: Request, { params }: Context) {
  try { checkOrigin(request); } catch (error) { return apiError(error); }
  const { id } = await params;
  return UUID.test(id) && await deletePattern(requireActor(), id) ? Response.json({ deleted: true }) : notFound();
}
export const GET = guarded(handleGET);
export const DELETE = guarded(handleDELETE);
