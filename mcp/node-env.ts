// Runs the app's browser and API code in plain Node for the MCP server:
// - `server-only` resolves to an empty module (only Next's bundler normally provides it);
// - .env.local is loaded and the working directory is the repo root, like `next dev`;
// - console.log goes to stderr, because stdout carries the MCP protocol;
// - `document.createElement("canvas")`, `Image` and the Manrope font come from @napi-rs/canvas, so the chart, mockup,
//   PDF preview and video drawing code runs unchanged;
// - fetch("/api/…") calls the matching route handler in-process, so client helpers (AI photo, SEO) work without a
//   running Next server;
// - those in-process calls carry a per-process secret that makes the image routes (artwork, mockup, bundle/image)
//   return their exact prompt and reference images instead of calling OpenAI/Gemini: the MCP client's own agent
//   generates the images (see agentImageRequested in lib/image-edit.ts).
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { createCanvas, GlobalFonts, Image } from "@napi-rs/canvas";

// Inside Next (the hosted /api/mcp route) the bundler already handles env, cwd and `server-only`.
const inNext = Boolean(process.env.NEXT_RUNTIME);
export const ROOT = inNext ? process.cwd() : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (!inNext) {
  process.chdir(ROOT);
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const empty = pathToFileURL(path.join(ROOT, "lib/empty-module.ts")).href;
  const stubs: Record<string, string> = { "server-only": empty, "next/font/google": pathToFileURL(path.join(ROOT, "mcp/next-fonts.ts")).href };
  registerHooks({ resolve: (specifier, context, next) => (stubs[specifier] ? { url: stubs[specifier], shortCircuit: true } : next(specifier, context)) });
}

// stdout carries the MCP protocol only when running standalone; inside Next, logs stay where they are.
if (!inNext) console.log = console.error;

const g = globalThis as Record<string, unknown>;
const canvasDocument = { createElement: (tag: string) => { if (tag !== "canvas") throw new Error(`No <${tag}> outside the browser.`); return createCanvas(1, 1); }, fonts: { load: async () => [] } };
// Standalone, the whole process is the MCP server, so the canvas globals can be real globals. Inside Next (the hosted
// /api/mcp route) the process also renders pages, and a global `document` makes Next and React think they are in a
// browser and crash every page. There the globals exist only inside an MCP request (withCanvasGlobals).
const canvasScope = new AsyncLocalStorage<true>();
export const withCanvasGlobals = <T>(fn: () => T) => (inNext ? canvasScope.run(true, fn) : fn());
if (!inNext) {
  g.document ??= canvasDocument;
  g.Image ??= Image;
} else if (!Object.getOwnPropertyDescriptor(globalThis, "document")?.get) {
  const scoped = (value: unknown) => ({ configurable: true, get: () => (canvasScope.getStore() ? value : undefined) });
  Object.defineProperty(globalThis, "document", scoped(canvasDocument));
  Object.defineProperty(globalThis, "Image", scoped(Image));
}
GlobalFonts.registerFromPath(path.join(ROOT, "public/fonts/Manrope-Regular.ttf"), "Manrope");
GlobalFonts.registerFromPath(path.join(ROOT, "public/fonts/Manrope-Bold.ttf"), "Manrope");
// The wordmark face, for listing infographic headings (same family name as the site CSS).
GlobalFonts.registerFromPath(path.join(ROOT, "public/fonts/CormorantGaramond-Medium.ttf"), "Cormorant Garamond");
// Fable & Row's look (brand.ts FABLE_THEME). This canvas ignores weight inside a family (the last file registered
// answers all), so the bold cut has its own family.
GlobalFonts.registerFromPath(path.join(ROOT, "public/fonts/InterTight-Bold.ttf"), "Inter Tight Heading");
GlobalFonts.registerFromPath(path.join(ROOT, "public/fonts/InterTight-Medium.ttf"), "Inter Tight");

// Exported so the hosted route re-installs it per request: on Vercel globalThis.fetch is swapped after module load,
// which left fetch("/api/…") unpatched ("Failed to parse URL from /api/ideas").
const agentImageToken = randomUUID();
(globalThis as { stitchAgentImageToken?: string }).stitchAgentImageToken = agentImageToken;
export function patchFetch() {
  if ((globalThis.fetch as { stitch?: true }).stitch) return;
  const realFetch = globalThis.fetch;
  globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const route = /^\/api\/([a-z/-]+)$/.exec(url)?.[1];
    if (!route) return realFetch(input, init);
    // Relative template import: Next's bundler includes every route handler, and plain Node resolves it as-is.
    const handler = await import(`../app/api/${route}/route.ts`);
    const method = (init?.method ?? "GET").toUpperCase() as "GET" | "POST";
    if (!handler[method]) return Response.json({ error: `No ${method} /api/${route}.` }, { status: 404 });
    const headers = new Headers(init?.headers);
    headers.set("x-stitch-agent-image", agentImageToken);
    return handler[method](new Request(`http://127.0.0.1/api/${route}`, { ...init, headers }));
  }, { stitch: true as const });
}
patchFetch();
