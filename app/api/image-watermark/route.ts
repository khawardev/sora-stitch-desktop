import { guarded } from "@/lib/api-guard";
import { cleanImageServer, inspectImageServer, type CleanMode } from "@/lib/image-watermark-server";
import { apiError } from "@/lib/openai-server";
import { checkOrigin } from "@/lib/request-origin";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const VALID_MODES = new Set<CleanMode>(["metadata", "rebuild", "pixel"]);

function parseBoolean(value: FormDataEntryValue | null, fallback: boolean): boolean {
  if (typeof value !== "string") return fallback;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return fallback;
}

async function handlePOST(request: Request) {
  try {
    checkOrigin(request);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return Response.json({ error: "Upload an image file to inspect or clean." }, { status: 400 });
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return Response.json({ error: "Image is over 25 MB. Choose a smaller image." }, { status: 400 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const action = typeof form.get("action") === "string" ? String(form.get("action")) : "clean";

    if (action === "inspect") {
      const report = await inspectImageServer(bytes, file.name);
      if (report.format === "unknown") {
        return Response.json(
          { error: "Unsupported image format. Upload PNG, JPEG, WebP, AVIF, HEIC, GIF, BMP, TIFF, or SVG." },
          { status: 400 },
        );
      }
      return Response.json({ ok: true, report }, { headers: { "Cache-Control": "no-store" } });
    }

    const rawMode = typeof form.get("mode") === "string" ? String(form.get("mode")) : "metadata";
    if (!VALID_MODES.has(rawMode as CleanMode)) {
      return Response.json({ error: "Invalid cleaning mode." }, { status: 400 });
    }

    const mode = rawMode as CleanMode;
    const stripIccProfile = parseBoolean(form.get("stripIccProfile"), false);
    const autoOrient = parseBoolean(form.get("autoOrient"), true);
    const rawIntensity = Number(form.get("pixelIntensity") ?? 0.5);
    const pixelIntensity = Number.isFinite(rawIntensity) ? Math.max(0.1, Math.min(0.7, rawIntensity)) : 0.5;

    const result = await cleanImageServer(bytes, file.name, {
      mode,
      stripIccProfile,
      autoOrient,
      pixelIntensity,
    });

    const cleanedBase64 = Buffer.from(result.bytes).toString("base64");
    return Response.json(
      {
        ok: true,
        fileName: result.fileName,
        mimeType: result.mimeType,
        modeApplied: result.modeApplied,
        cleanedBase64,
        actions: result.actions,
        reportBefore: result.reportBefore,
        reportAfter: result.reportAfter,
        pixelPerturbed: result.pixelPerturbed,
        residualRiskNote: result.residualRiskNote,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}

export const POST = guarded(handlePOST);
