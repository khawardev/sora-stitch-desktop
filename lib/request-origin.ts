// A call from this process's own MCP server (mcp/node-env.ts): only it knows the per-process secret.
export function inProcess(request: Request) {
  const token = (globalThis as { stitchAgentImageToken?: string }).stitchAgentImageToken;
  return Boolean(token) && request.headers.get("x-stitch-agent-image") === token;
}

// shortcut: per-instance memory, so the limit is per warm instance, not global; move to KV/Upstash if bots still get through.
const hits = new Map<string, number[]>();
const WINDOW = 60_000, MAX_HITS = 120;

// Paid routes (AI, uploads, storage) only answer this app's pages: browsers always send Origin on POST/PUT/DELETE, so a
// missing one means a script. Each IP also gets at most 120 calls a minute, so a bot can't drain the usage quota.
export function checkOrigin(request: Request) {
  if (inProcess(request)) return;
  const origin = request.headers.get("origin");
  const expected = new URL(request.url);
  // Next's internal request URL may use localhost even when the browser uses 127.0.0.1.
  const host = request.headers.get("host");
  if (host) expected.host = host;
  if (origin !== expected.origin) throw new Error("Requests must come from this app.");
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local", now = Date.now();
  const recent = (hits.get(ip) ?? []).filter(t => now - t < WINDOW);
  if (recent.length >= MAX_HITS) throw new Error("Too many requests. Wait a minute and try again.");
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [key, times] of hits) if (now - times[times.length - 1] >= WINDOW) hits.delete(key);
}
