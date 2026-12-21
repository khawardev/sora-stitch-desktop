import "server-only";
import { gemini } from "./gemini";
import { STITCH_RULES } from "./idea-catalog";
import { parseImageSettings } from "./image-model";
import { checkOrigin } from "./request-origin";
import { inlineUploads } from "./storage";
export async function readBody(request: Request, limit = 65536): Promise<Record<string, unknown>> {
  checkOrigin(request);
  const text = await request.text();
  if (text.length > limit) throw new Error("This request is too large.");
  return await inlineUploads(JSON.parse(text), limit) as Record<string, unknown>;
}
// `signal` is the incoming request's: when the user stops a generation, the OpenAI call is dropped too.
// OpenAI is the main provider; when it fails (no key, billing, rate limit, outage, timeout) and GEMINI_API_KEY is
// set, the same request goes to Gemini. A 400 is the request's own fault (and image-edit retries on it), so no fallback.
export async function openai(endpoint: string, body: unknown, timeout = 180000, signal?: AbortSignal, fallback: (endpoint: string, body: unknown, timeout: number, signal?: AbortSignal) => Promise<unknown> = gemini) {
  try { return await openaiRequest(endpoint, body, timeout, signal); }
  catch (error) {
    if (!process.env.GEMINI_API_KEY || signal?.aborted || (error instanceof Error && /\(400\)/.test(error.message))) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`OpenAI ${endpoint} failed (${reason}); using Gemini.`);
    try { return await fallback(endpoint, body, timeout, signal); }
    catch (fallback) { throw new Error(`${reason} Gemini fallback also failed: ${fallback instanceof Error ? fallback.message : fallback}`); }
  }
}
async function openaiRequest(endpoint: string, body: unknown, timeout: number, signal?: AbortSignal) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("Add OPENAI_API_KEY to .env.local and restart the app.");
  // FormData (image edits with a reference image) sets its own multipart content type.
  const form = body instanceof FormData;
  const response = await fetch(`https://api.openai.com/v1/${endpoint}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, ...(form ? {} : { "Content-Type": "application/json" }) }, body: form ? body : JSON.stringify(body), signal: signal ? AbortSignal.any([AbortSignal.timeout(timeout), signal]) : AbortSignal.timeout(timeout) });
  if (!response.ok) {
    if (response.status === 401) throw new Error("OpenAI rejected the API key. Check your server configuration.");
    if (response.status === 429) throw new Error("OpenAI usage limit reached. Check billing or try again later.");
    if (response.status === 403) throw new Error("Your OpenAI account cannot access this model. Check model access and verification.");
    const detail = await response.json().then(data => data?.error?.message, () => undefined);
    throw new Error(`OpenAI could not complete the request (${response.status})${typeof detail === "string" ? `: ${detail.slice(0, 300)}` : ". Try again."}`);
  }
  return response.json();
}
export async function structured(prompt: string, name: string, schema: unknown, instructions: string = STITCH_RULES, signal?: AbortSignal) {
  return structuredResponse(process.env.OPENAI_TEXT_MODEL || "gpt-4.1-mini", prompt, name, schema, instructions, 180000, signal);
}
// The model for SEO and inspiration analysis: it reads attached PDFs and images.
export const visionModel = () => process.env.OPENAI_SEO_MODEL || "gpt-5.5";
// `input` is a plain prompt or a list of Responses API messages (for attached files and images).
export async function structuredResponse(model: string, input: unknown, name: string, schema: unknown, instructions: string, timeout = 180000, signal?: AbortSignal) {
  const result = await openai("responses", { model, instructions, input, text: { format: { type: "json_schema", name, strict: true, schema } } }, timeout, signal);
  const output = result.output?.flatMap((item: {content?: {type: string; text?: string}[]}) => item.content || []).find((item: {type: string}) => item.type === "output_text")?.text;
  if (!output) throw new Error("No usable concept returned. Try a different theme.");
  return JSON.parse(output);
}
export function dataImage(value: unknown, label: string) {
  const match = typeof value === "string" ? /^data:image\/(jpeg|png);base64,([a-z0-9+/=]+)$/i.exec(value) : null;
  if (!match) throw new Error(`The ${label} image is missing. Try again.`);
  return { url: value as string, blob: new Blob([Buffer.from(match[2], "base64")], { type: `image/${match[1].toLowerCase()}` }) };
}
export function apiError(error: unknown) { return Response.json({ error: error instanceof Error && error.name !== "TimeoutError" ? error.message : "Generation timed out. Please try again." }, { status: 400 }); }
export const stringSchema = { type: "string" };
// The image model and quality the user chose (sent as `image` in the request body), or the feature's server default.
export function imageChoice(value: unknown, fallback: string) {
  const { model, quality } = parseImageSettings(value);
  return { model: model || fallback, quality };
}
