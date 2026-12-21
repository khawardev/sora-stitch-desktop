import { apiError, dataImage, readBody, structuredResponse, visionModel } from "@/lib/openai-server";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 60;

// The short design name for the PDFs: the subject part of the SEO title ("Blue Hair Boy"), read from a small preview.
const INSTRUCTIONS = `Name this needlework design for the cover of its PDF pattern. Return the short, specific subject a buyer would search, 2-4 words in Title Case, with at most 2 descriptive words (colors, style) before the subject: "Blue Hair Boy", "Ginger Cat", "Christmas Gnome", "Highland Cow", "Bigfoot". If the design has lettering, use its main words. Never include "cross stitch", "crochet", "tapestry", "pattern", sizes, counts, filenames, serial numbers, quotes or punctuation. Describe only what is visible.`;
const schema = { type: "object", additionalProperties: false, required: ["name"], properties: { name: { type: "string" } } };
async function handlePOST(request: Request) {
  try {
    const image = dataImage((await readBody(request, 1_500_000)).image, "pattern preview");
    const result = await structuredResponse(visionModel(), [{ role: "user", content: [{ type: "input_image", image_url: image.url, detail: "low" }] }], "pattern_name", schema, INSTRUCTIONS, 60000);
    const name = String(result?.name ?? "").replace(/["|,.:;!?]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!name) throw new Error("No name was returned. Try again.");
    return Response.json({ name });
  } catch (error) { return apiError(error); }
}
export const POST = guarded(handlePOST, { feature: "text" });
