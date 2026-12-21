import { readFile } from "node:fs/promises";
import { filePath, TYPES } from "@/lib/storage";
export const runtime = "nodejs";

// Serves stored files (lib/storage.ts urlOf): templates, MCP outputs, generated images.
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  try {
    const key = (await params).path.join("/");
    const data = await readFile(filePath(key));
    return new Response(new Uint8Array(data), { headers: { "Content-Type": TYPES[key.split(".").pop()!.toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch { return new Response("Not found", { status: 404 }); }
}
