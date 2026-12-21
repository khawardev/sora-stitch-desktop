import { apiError, readBody } from "@/lib/openai-server";
import { z } from "zod";
import { checkOrigin } from "@/lib/request-origin";
import { createTemplate, deleteTemplate, listTemplates, updateTemplate } from "@/lib/template-store";
import { boxSchema, cropsSchema, overlaySchema, paddingSchema, ratioSchema, TEMPLATE_KINDS } from "@/lib/template-mockup";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 60;

// Mockup templates for the Listing photos page (the MCP server calls lib/template-store directly).
// GET ?search=&kind= lists, POST uploads (background as a data URL; missing areas are detected), PATCH changes any
// settings, DELETE ?id= removes one. /api/templates/detect suggests areas, /api/templates/pick picks at random.
const safe = z.number().min(0).max(0.45).optional();
const noStore = { headers: { "Cache-Control": "no-store" } };
const kind = z.enum(TEMPLATE_KINDS).optional();
async function handleGET(request: Request) {
  try { const params = new URL(request.url).searchParams; return Response.json({ templates: await listTemplates(params.get("search") ?? "", kind.parse(params.get("kind") ?? undefined)) }, noStore); }
  catch (error) { return apiError(error); }
}
async function handlePOST(request: Request) {
  try {
    // The browser sends the background downscaled to 2400px, well under Vercel's 4.5 MB body limit.
    const body = await readBody(request, 4_400_000);
    const match = typeof body.image === "string" ? /^data:image\/[a-z+]+;base64,([a-z0-9+/=]+)$/i.exec(body.image) : null;
    if (!match) throw new Error("Upload a background image.");
    return Response.json(await createTemplate({ name: String(body.name ?? ""), kind: kind.parse(body.kind), image: Buffer.from(match[1], "base64"), overlay: overlaySchema.optional().parse(body.overlay), subjectBox: boxSchema.optional().parse(body.subjectBox), crops: cropsSchema.optional().parse(body.crops), safeTop: safe.parse(body.safeTop), safeBottom: safe.parse(body.safeBottom), padding: paddingSchema.optional().parse(body.padding) }));
  } catch (error) { return apiError(error); }
}
async function handlePATCH(request: Request) {
  try {
    const body = await readBody(request);
    return Response.json(await updateTemplate(String(body.templateId), z.object({
      name: z.string().max(120).optional(), overlay: overlaySchema.optional(), subjectBox: boxSchema.optional(), crops: cropsSchema.optional(),
      autoCrops: z.array(ratioSchema).max(20).optional(), removeCrops: z.array(z.string()).max(20).optional(), safeTop: safe, safeBottom: safe, padding: paddingSchema.optional(),
    }).parse(body)));
  } catch (error) { return apiError(error); }
}
async function handleDELETE(request: Request) {
  try { checkOrigin(request); return Response.json(await deleteTemplate(new URL(request.url).searchParams.get("id") ?? "")); }
  catch (error) { return apiError(error); }
}
export const GET = guarded(handleGET);
export const POST = guarded(handlePOST, { feature: "text" });
export const PATCH = guarded(handlePATCH);
export const DELETE = guarded(handleDELETE);
