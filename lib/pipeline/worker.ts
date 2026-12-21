import { initializeImageMagick } from "@imagemagick/magick-wasm";
import { createPipeline } from "./engine";
import type { ConversionSettings, PixelBuffer } from "../types";

type Job = { id: number; source: string; pixels: PixelBuffer; settings: ConversionSettings; title: string };
// The bundler emits the .wasm as a static asset and rewrites this URL (webpack and Turbopack both handle new URL()).
// Turbopack resolves it against a file:// import.meta.url inside workers, and magick-wasm only fetches http(s), so the
// asset path is re-resolved against the page origin.
const wasm = new URL(new URL("@imagemagick/magick-wasm/magick.wasm", import.meta.url).pathname, self.location.origin);
const ready = initializeImageMagick(wasm);
const convert = createPipeline();
// This worker lives for the whole session so its step caches survive. Requests that arrive while one is running are
// coalesced: only the newest runs, the skipped ones are reported as cancelled.
let latest: Job | null = null, scheduled = false;
self.onmessage = (event: MessageEvent<Job>) => {
  if (latest) self.postMessage({ id: latest.id, cancelled: true });
  latest = event.data;
  if (!scheduled) { scheduled = true; setTimeout(run); }
};
async function run() {
  const job = latest!;
  latest = null; scheduled = false;
  try {
    await ready;
    self.postMessage({ id: job.id, pattern: convert(job.pixels, job.source, job.settings, job.title, progress => self.postMessage({ id: job.id, progress })) });
  } catch (error) {
    self.postMessage({ id: job.id, error: error instanceof Error ? error.message : "Conversion failed." });
  }
}
