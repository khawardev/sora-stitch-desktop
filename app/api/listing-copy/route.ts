import { apiError, openai, readBody, visionModel } from "@/lib/openai-server";
import { COPY_SCHEMA, copyInstructions, copyPrompt, DEFAULT_DESCRIPTION, DEFAULT_TITLE, usageCost, validRange, generateCopyInRange, type CopyField, type Range } from "@/lib/bulk-editor";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 120;

// Generate listing copy within the seller’s character ranges.
function range(value: unknown, fallback: Range, limit: number): Range {
  const v = value as Partial<Range> | undefined, min = Math.round(Number(v?.min)), max = Math.round(Number(v?.max));
  if (value === undefined) return fallback;
  if (!validRange({ min, max }, limit)) throw new Error(`Choose a valid character range between 1 and ${limit}, with minimum at or below maximum.`);
  return { min, max };
}
async function handlePOST(request: Request) {
  try {
    const body = await readBody(request, 1_500_000);
    const image = String(body.image || "");
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(image)) throw new Error("Attach the image.");
    const keywords = Array.isArray(body.keywords) ? body.keywords.filter((k): k is string => typeof k === "string").map(k => k.slice(0, 60)).slice(0, 50) : [];
    const title = range(body.title, DEFAULT_TITLE, 140), description = range(body.description, DEFAULT_DESCRIPTION, 5000);
    const fields: CopyField[] = Array.isArray(body.fields)
      ? [...new Set(body.fields.filter((field): field is CopyField => field === "title" || field === "description"))]
      : ["title", "description"];
    if (!fields.length) throw new Error("Choose a title or description to generate.");
    const model = process.env.OPENAI_LISTING_MODEL || visionModel();
    const input = [{ role: "user", content: [{ type: "input_image", image_url: image, detail: "high" }, { type: "input_text", text: copyPrompt(String(body.instructions || ""), keywords, String(body.name || "")) }] }];
    // Short copy needs little thinking; low effort keeps reasoning tokens (billed as output) small.
    const reasoning = /^(gpt-5|o\d)/.test(model) ? { reasoning: { effort: "low" } } : {};
    const deadline = Date.now() + 105000;
    let cost = 0;
    const copy = await generateCopyInRange(async feedback => {
      request.signal.throwIfAborted();
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("Generation timed out. Retry this row.");
      const result = await openai("responses", { model, instructions: `${copyInstructions(title, description)}${feedback ? `\n\n${feedback}` : ""}`, input, ...reasoning, text: { format: { type: "json_schema", name: "listing_copy", strict: true, schema: COPY_SCHEMA } } }, remaining, request.signal);
      cost += usageCost(model, result.usage) ?? 0;
      const text = result.output?.flatMap((item: { content?: { type: string; text?: string }[] }) => item.content || []).find((item: { type: string }) => item.type === "output_text")?.text;
      if (!text) throw new Error("No title or description was returned. Try again.");
      const parsed = JSON.parse(text);
      return { title: typeof parsed.title === "string" ? parsed.title.trim() : "", description: typeof parsed.description === "string" ? parsed.description.trim() : "" };
    }, title, description, fields);
    return Response.json({ ...copy, model, cost });
  } catch (error) { return apiError(error); }
}
export const POST = guarded(handlePOST, { feature: "text" });
