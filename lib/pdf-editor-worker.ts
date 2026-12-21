import { parsePdfOptions } from "./pdf-editor-options";
import { editPdf, inspectPdf } from "./pdf-editor-mupdf";

// MuPDF runs in the browser: Vercel functions reject request bodies over 4.5 MB.
self.onmessage = async ({ data }: MessageEvent<{ bytes: ArrayBuffer; action: "inspect" | "edit"; options?: unknown }>) => {
  try {
    const bytes = new Uint8Array(data.bytes);
    if (data.action === "inspect") postMessage({ scan: await inspectPdf(bytes) });
    else {
      const pdf = await editPdf(bytes, parsePdfOptions(data.options));
      postMessage({ pdf }, { transfer: [pdf.buffer] });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const safe = /^(Choose|This PDF|This file|Select|Invalid|Removal areas|The selected)/.test(message);
    postMessage({ error: safe ? message : "This PDF could not be processed. Try an unlocked, optimized copy." });
  }
};
