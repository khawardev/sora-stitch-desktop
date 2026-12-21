import "server-only";
import sharp from "sharp";
import { blobPart, generate, type Part } from "./gemini";
import { cutBackdrop } from "./pattern";

// Kept apart from gemini.ts so only routes that generate images bundle sharp (~18 MB of libvips each on Vercel).

// Gemini has no transparent output: ask for a flat white backdrop and cut it away from the edges inward.
async function image(prompt: string, size: string, transparent: boolean, inputs: Part[], timeout: number, signal?: AbortSignal) {
  const [w, h] = size.split("x").map(Number);
  const backdrop = transparent ? "\n\nBackground: one flat, pure white (#FFFFFF) backdrop with no shadow, texture, border or ground, and never a grey-and-white checkerboard transparency pattern; the design must not touch the image edges." : "";
  const parts = await generate(process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image", {
    contents: [{ role: "user", parts: [...inputs, { text: prompt + backdrop }] }],
    generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: w > h ? "3:2" : w < h ? "2:3" : "1:1" } },
  }, timeout, signal);
  const data = parts.find(p => p.inlineData)?.inlineData?.data;
  if (!data) throw new Error("Gemini returned no image. Please retry.");
  let png = sharp(Buffer.from(data, "base64")).ensureAlpha();
  if (transparent) {
    const { data: raw, info } = await png.raw().toBuffer({ resolveWithObject: true });
    const cut = cutBackdrop(new Uint8ClampedArray(raw), info.width, info.height);
    png = sharp(Buffer.from(cut), { raw: { width: info.width, height: info.height, channels: 4 } });
  }
  return { data: [{ b64_json: (await png.png().toBuffer()).toString("base64") }] };
}

// Image fallback for `openai()`: pass as its `fallback` argument from code that calls the image endpoints.
export async function geminiImage(endpoint: string, body: unknown, timeout: number, signal?: AbortSignal) {
  if (endpoint === "images/generations") {
    const b = body as { prompt: string; size?: string; background?: string };
    return image(b.prompt, b.size ?? "1024x1024", b.background === "transparent", [], timeout, signal);
  }
  if (endpoint === "images/edits" && body instanceof FormData) {
    const inputs = await Promise.all(body.getAll("image[]").filter((v): v is File => typeof v !== "string").map(blobPart));
    return image(String(body.get("prompt")), String(body.get("size") ?? "1024x1024"), body.get("background") === "transparent", inputs, timeout, signal);
  }
  throw new Error(`No Gemini fallback for ${endpoint}.`);
}
