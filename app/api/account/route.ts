import { z } from "zod";
import { saveSettings } from "@/lib/local-account";
import { apiError, readBody } from "@/lib/openai-server";
import { checkOrigin } from "@/lib/request-origin";
export const runtime = "nodejs";

// POST: save profile, shop branding or AI keys (lib/local-account.ts). Only the fields sent change.
const text = (max: number) => z.string().trim().max(max).optional();
const schema = z.object({ name: text(60), shopName: text(60), shopUrl: text(120), shops: text(10_000), openaiKey: text(300), geminiKey: text(300), githubToken: text(300) });

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    await saveSettings(schema.parse(await readBody(request)));
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}
