import "server-only";
import { geminiImage } from "./gemini-image";
import { dataImage, openai } from "./openai-server";
export { dataImage };
import { inProcess } from "./request-origin";

// Largest output first, so the stitches are drawn with real detail rather than upscaled. If the model rejects a
// setting, the next attempt drops it.
const ATTEMPTS: Record<string, string>[] = [{ size: "2048x2048", input_fidelity: "high" }, { size: "2048x2048" }, { size: "1024x1024", input_fidelity: "high" }, { size: "1024x1024" }];

// MCP mode (mcp/node-env.ts): the calling agent makes the image with its own image model, so the route answers with the
// exact prompt, size and reference images (in the order the prompt refers to them) instead of calling OpenAI/Gemini.
// Only this process's own in-process calls know the secret; web requests always get the real image.
export const agentImageRequested = inProcess;
export async function agentImageResponse(prompt: string, images: [Blob, string][], spec: { size: string; transparent?: boolean }) {
  const references = await Promise.all(images.map(async ([blob, name]) => ({ name, dataUrl: `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString("base64")}` })));
  return Response.json({ agentImage: { prompt, ...spec, references } });
}
export async function photograph(images: [Blob, string][], prompt: string, choice: { model: string; quality: string }, signal?: AbortSignal) {
  let lastError: unknown;
  for (const extra of ATTEMPTS) {
    const form = new FormData();
    form.append("model", choice.model);
    for (const [blob, name] of images) form.append("image[]", blob, name);
    form.append("prompt", prompt);
    form.append("output_format", "png");
    form.append("quality", choice.quality);
    form.append("n", "1");
    for (const [key, value] of Object.entries(extra)) form.append(key, value);
    try { return await openai("images/edits", form, 200000, signal, geminiImage); }
    catch (error) {
      // Only an unsupported setting is worth retrying; anything else (key, billing, timeout) fails straight away.
      if (!(error instanceof Error && /\(400\)/.test(error.message) && /size|fidelity|parameter|unsupported|invalid/i.test(error.message))) throw error;
      lastError = error;
    }
  }
  throw lastError;
}
