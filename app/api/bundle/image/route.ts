import sharp from "sharp";
import { bundleImagePrompt, MAX_INSPIRATIONS, validateBundleBrief, validateShot } from "@/lib/bundle-prompt";
import { agentImageRequested, agentImageResponse, dataImage, photograph } from "@/lib/image-edit";
import { apiError, imageChoice, readBody } from "@/lib/openai-server";
import { fileResponse } from "@/lib/storage";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 300;

// One bundle listing image: the contact sheet (and inspiration images) go to the image model with one planned shot.
// Delivered at 2000px like the other listing photos.
async function handlePOST(request: Request) {
  try {
    const body = await readBody(request, 12_000_000);
    const brief = validateBundleBrief(body), shot = validateShot(body.shot), sheet = dataImage(body.sheet, "designs");
    const inspirations = (Array.isArray(body.inspirations) ? body.inspirations : []).slice(0, MAX_INSPIRATIONS).map(i => dataImage(i, "inspiration"));
    const images: [Blob, string][] = [[sheet.blob, "designs.jpg"], ...inspirations.map((i, n) => [i.blob, `inspiration-${n + 1}.jpg`] as [Blob, string])];
    const prompt = bundleImagePrompt(brief, shot, inspirations.length);
    if (agentImageRequested(request)) return await agentImageResponse(prompt, images, { size: "2048x2048" });
    const choice = imageChoice(body.image, process.env.OPENAI_BUNDLE_IMAGE_MODEL || process.env.OPENAI_MOCKUP_IMAGE_MODEL || "gpt-image-2");
    const image = await photograph(images, prompt, choice, request.signal);
    const data = image.data?.[0]?.b64_json;
    if (!data) throw new Error("OpenAI returned no image. Please retry.");
    // Plain libjpeg: mozjpeg is several times slower (Active CPU) for ~10% smaller files.
    const jpeg = await sharp(Buffer.from(data, "base64")).resize(2000, 2000).jpeg({ quality: 92 }).toBuffer();
    return await fileResponse(jpeg, "image/jpeg");
  } catch (error) { return apiError(error); }
}
export const POST = guarded(handlePOST, { feature: "image" });
