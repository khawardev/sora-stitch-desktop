import {readCompositionLayout} from "@/lib/composition-layout";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { artworkCanvas, artworkPrompt, matchingArtworkPrompt, pieceCanvas, validateIdeaSettings, validatePieceFormat } from "@/lib/idea-catalog";
import { apiError, imageChoice, openai, readBody } from "@/lib/openai-server";
import { artworkPngResponse } from "@/lib/artwork-response";
import { geminiImage } from "@/lib/gemini-image";
import { agentImageRequested, agentImageResponse } from "@/lib/image-edit";
import { guarded } from "@/lib/api-guard";
import { dataPath } from "@/lib/local-data";
export const runtime = "nodejs";
export const maxDuration = 240;
const folder = dataPath("artwork");
async function handleGET() {
  if (process.env.VERCEL === "1") return Response.json({artworks:[]}, {headers:{"Cache-Control":"no-store"}});
  try {
    const files = (await readdir(folder)).filter(file => file.endsWith(".json"));
    const records = await Promise.all(files.map(async file => JSON.parse(await readFile(path.join(folder, file), "utf8"))));
    return Response.json({artworks: records.sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0,24)}, {headers:{"Cache-Control":"no-store"}});
  } catch { return Response.json({artworks:[]}); }
}
async function handlePOST(request: Request) {
  try {
    // Same-style patterns carry the inspiration image, so they need room for it.
    const body = await readBody(request, 3_000_000);
    const settings = validateIdeaSettings(body.settings);
    if (typeof body.prompt !== "string" || body.prompt.length < 10 || body.prompt.length > 6000) throw new Error("Enter a concept prompt between 10 and 6,000 characters.");
    const choice = imageChoice(body.image, process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-sunburst");
    let result;
    if (body.format !== undefined) {
      // Same-style pattern: the inspiration image goes to the image model as a style reference.
      const format = validatePieceFormat(body.format);
      const match = typeof body.reference === "string" ? /^data:image\/jpeg;base64,([a-z0-9+/=]+)$/i.exec(body.reference) : null;
      if (!match) throw new Error("The inspiration image is missing. Upload it again.");
      const inspiration = new Blob([Buffer.from(match[1], "base64")], { type: "image/jpeg" }), prompt = matchingArtworkPrompt(format, body.prompt), size = pieceCanvas(format.aspect);
      if (agentImageRequested(request)) return await agentImageResponse(prompt, [[inspiration, "inspiration.jpg"]], { size, transparent: true });
      const form = new FormData();
      form.append("model", choice.model);
      form.append("image[]", inspiration, "inspiration.jpg");
      form.append("prompt", prompt);
      form.append("background", "transparent");
      form.append("output_format", "png");
      form.append("size", size);
      form.append("quality", choice.quality);
      form.append("n", "1");
      result = await openai("images/edits", form, undefined, request.signal, geminiImage);
    } else {
      const layout = readCompositionLayout(body.layout), prompt = artworkPrompt(settings, body.prompt, layout), size = artworkCanvas(settings, layout);
      if (agentImageRequested(request)) return await agentImageResponse(prompt, [], { size, transparent: true });
      result = await openai("images/generations", { model: choice.model, prompt, background: "transparent", output_format: "png", size, quality: choice.quality, n: 1 }, undefined, request.signal, geminiImage);
    }
    const data = result.data?.[0]?.b64_json;
    if (!data) throw new Error("OpenAI returned no image. Please retry.");
    const png = Buffer.from(data, "base64");
    const metadata = await sharp(png).metadata();
    const stats = await sharp(png).stats();
    if (!metadata.hasAlpha || stats.channels[3]?.min !== 0) throw new Error("The generated image has no transparent area. Adjust your concept and try again.");
    const id = randomUUID();
    return await artworkPngResponse(png, id);
  } catch (error) { return apiError(error); }
}
export const GET = guarded(handleGET);
export const POST = guarded(handlePOST, { feature: "image" });
