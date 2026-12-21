import sharp from "sharp";
import { aiBundlePrompt, aiMockupPrompt, detailPrompt, genericScene, parseScene, parseListingDisplay, referenceFor, SCENE_INSTRUCTIONS, SCENE_SCHEMA, sceneRequest, validateAiMockupBrief, wallFramePrompt } from "@/lib/ai-mockup-prompt";
import { agentImageRequested, agentImageResponse, dataImage, photograph } from "@/lib/image-edit";
import { apiError, imageChoice, readBody, structuredResponse, visionModel } from "@/lib/openai-server";
import { fileResponse } from "@/lib/storage";
import { guarded } from "@/lib/api-guard";
export const runtime = "nodejs";
export const maxDuration = 300;

// AI listing photo: one design is photographed in one light oak frame on a plain wall (wallFramePrompt), or, with the
// "scene"/"ornament" display, in an art-directed in-use vignette (aiMockupPrompt). For
// bundles, a vision model art-directs a hoop flat lay first, then the image model photographs it with the gridded chart,
// the procedural hoop-grid mockup and, for uploads, the original artwork. The photo is
// delivered at 2000px (Etsy's recommended size) so it matches the other listing photos.
const imageModel = () => process.env.OPENAI_MOCKUP_IMAGE_MODEL || "gpt-image-2";
async function handlePOST(request: Request) {
  try {
    const body = await readBody(request, 12_000_000);
    const brief = validateAiMockupBrief(body), reference = dataImage(body.reference, "mockup"), chart = dataImage(body.chart, "chart");
    const artwork = body.artwork === undefined ? null : dataImage(body.artwork, "uploaded");
    // A bundle photo shows several minis in a grid of small hoops (the reference and chart are grids of them).
    const bundle = body.bundle === undefined ? 0 : Number(body.bundle);
    if (bundle && (!Number.isInteger(bundle) || bundle < 2 || bundle > 25)) throw new Error("A bundle photo holds 2 to 25 designs.");
    const display = parseListingDisplay(body.display);
    // In-use hero for one design: the art director plans a themed vignette (or a tree ornament), then it is photographed.
    if (!bundle && (display === "scene" || display === "ornament")) {
      const looks = [chart, ...(artwork ? [artwork] : [])].map(image => ({ type: "input_image", image_url: image.url, detail: "high" }));
      // An MCP agent makes the photo with its own image model; it gets a self-planning scene, so no text model is called.
      const scene = agentImageRequested(request) ? genericScene(brief, display) : parseScene(await structuredResponse(visionModel(), [{ role: "user", content: [...looks, { type: "input_text", text: sceneRequest(brief, Boolean(artwork), display, false) }] }], "mockup_scene", SCENE_SCHEMA, SCENE_INSTRUCTIONS, 90000, request.signal), display);
      const layout = scene.presentation === "hoop" && body.hoopReference ? dataImage(body.hoopReference, "hoop mockup") : reference;
      const images: [Blob, string][] = [[layout.blob, "layout.jpg"], [chart.blob, "chart.png"], ...(artwork ? [[artwork.blob, "artwork.png"] as [Blob, string]] : [])];
      return await photo(images, aiMockupPrompt(brief, scene, Boolean(artwork), referenceFor(scene.presentation), display), body.image, request);
    }
    if (!bundle && display === "detail") {
      const layout = body.hoopReference ? dataImage(body.hoopReference, "hoop mockup") : reference;
      const images: [Blob, string][] = [[layout.blob, "layout.jpg"], [chart.blob, "chart.png"], ...(artwork ? [[artwork.blob, "artwork.png"] as [Blob, string]] : [])];
      return await photo(images, detailPrompt(brief, Boolean(artwork)), body.image, request);
    }
    // Otherwise a single design gets the one clean light-oak frame on a plain wall (no scene planning, no hoop).
    if (!bundle) {
      const images: [Blob, string][] = [[reference.blob, "layout.jpg"], [chart.blob, "chart.png"], ...(artwork ? [[artwork.blob, "artwork.png"] as [Blob, string]] : [])];
      return await photo(images, wallFramePrompt(brief, Boolean(artwork), true, display === "hoop" ? "auto" : display), body.image, request);
    }
    const looks = [chart, ...(artwork ? [artwork] : [])].map(image => ({ type: "input_image", image_url: image.url, detail: "high" }));
    const input = [{ role: "user", content: [...looks, { type: "input_text", text: sceneRequest(brief, Boolean(artwork), "auto", false) + `\nBUNDLE: ${bundle} mini designs (the chart shows them in a grid) photographed together as a top-down flat lay of ${bundle} small round wooden embroidery hoops. Choose "hoop", use the display field for the hoop finish and the surface field for the flat-lay surface; backdrop is "none" and foreground lists small items for the outer corners.` }] }];
    const result = await structuredResponse(visionModel(), input, "mockup_scene", SCENE_SCHEMA, SCENE_INSTRUCTIONS, 90000, request.signal);
    const images: [Blob, string][] = [[reference.blob, "layout.jpg"], [chart.blob, "chart.png"], ...(artwork ? [[artwork.blob, "artwork.png"] as [Blob, string]] : [])];
    const prompt = aiBundlePrompt(brief, parseScene(result, "auto"), bundle);
    return await photo(images, prompt, body.image, request);
  } catch (error) { return apiError(error); }
}

async function photo(images: [Blob, string][], prompt: string, choice: unknown, request: Request) {
  if (agentImageRequested(request)) return agentImageResponse(prompt, images, { size: "2048x2048" });
  const image = await photograph(images, prompt, imageChoice(choice, imageModel()), request.signal);
  const data = image.data?.[0]?.b64_json;
  if (!data) throw new Error("OpenAI returned no image. Please retry.");
  // Plain libjpeg: mozjpeg is several times slower (Active CPU) for ~10% smaller files.
  const jpeg = await sharp(Buffer.from(data, "base64")).resize(2000, 2000).jpeg({ quality: 92 }).toBuffer();
  return fileResponse(jpeg, "image/jpeg");
}
export const POST = guarded(handlePOST, { feature: "image" });
