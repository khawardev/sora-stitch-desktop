import "server-only";

// Gemini stand-in for the OpenAI endpoints the app uses (images live in gemini-image.ts, the only part that needs sharp). It takes the same request body and returns the same
// response shape, so `openai()` can fall back to it without any caller changing.
export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };
type Content = { type: string; text?: string; image_url?: string; file_data?: string };

const dataPart = (url: string): Part => {
  const match = /^data:([^;]+);base64,([\s\S]+)$/.exec(url);
  if (!match) throw new Error("Gemini fallback only accepts inline (data URL) images and files.");
  return { inlineData: { mimeType: match[1], data: match[2] } };
};
export const blobPart = async (blob: Blob): Promise<Part> => ({ inlineData: { mimeType: blob.type || "image/png", data: Buffer.from(await blob.arrayBuffer()).toString("base64") } });

export async function generate(model: string, request: unknown, timeout: number, signal?: AbortSignal) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Add GEMINI_API_KEY to use the Gemini fallback.");
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify(request), signal: signal ? AbortSignal.any([AbortSignal.timeout(timeout), signal]) : AbortSignal.timeout(timeout) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Gemini could not complete the request (${response.status})${data?.error?.message ? `: ${String(data.error.message).slice(0, 300)}` : "."}`);
  return (data?.candidates?.[0]?.content?.parts ?? []) as { text?: string; thought?: boolean; inlineData?: { mimeType: string; data: string } }[];
}

async function responses(body: { instructions?: string; input: unknown; text?: { format?: { schema?: unknown } } }, timeout: number, signal?: AbortSignal) {
  const messages = typeof body.input === "string" ? [{ role: "user", content: [{ type: "input_text", text: body.input }] }] : body.input as { role: string; content: string | Content[] }[];
  const contents = messages.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: typeof m.content === "string" ? [{ text: m.content }] : m.content.map(c => c.type === "input_image" ? dataPart(c.image_url!) : c.type === "input_file" ? dataPart(c.file_data!) : { text: c.text ?? "" }),
  }));
  const schema = body.text?.format?.schema;
  const parts = await generate(process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash", {
    ...(body.instructions ? { systemInstruction: { parts: [{ text: body.instructions }] } } : {}),
    contents,
    ...(schema ? { generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema } } : {}),
  }, timeout, signal);
  const text = parts.filter(p => p.text && !p.thought).map(p => p.text).join("");
  return { output: [{ content: [{ type: "output_text", text }] }] };
}


// Text fallback for `openai()`. Image endpoints are handled by `geminiImage`, which image callers pass in.
export async function gemini(endpoint: string, body: unknown, timeout: number, signal?: AbortSignal) {
  if (endpoint === "responses") return responses(body as Parameters<typeof responses>[0], timeout, signal);
  throw new Error(`No Gemini fallback for ${endpoint}.`);
}
