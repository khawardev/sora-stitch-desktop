import { readFile } from "node:fs/promises";
import { guarded } from "@/lib/api-guard";
import { dataPath } from "@/lib/local-data";
async function handleGET(_request: Request, {params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  if (!/^[a-f0-9-]{36}$/.test(id)) return new Response("Not found", {status:404});
  try {
    const file = await readFile(dataPath("artwork", `${id}.png`));
    return new Response(file, {headers: {"Content-Type":"image/png", "Cache-Control":"private, max-age=86400", "X-Content-Type-Options":"nosniff"}});
  } catch { return new Response("Not found", {status:404}); }
}
export const GET = guarded(handleGET);
