import type { TapestryPattern } from "./tapestry";
import { needsName } from "./tapestry-seo";

// Older drafts did not record whether their title was an uploaded filename. Resolve those once too.
export function needsTapestryName(p: TapestryPattern): boolean {
  if (p.titleSource === "manual") return !p.title.trim();
  return p.titleSource !== "generated" || needsName(p.title);
}

// Await this before making any export or SEO request, so every asset uses the same name.
export async function nameTapestry(p: TapestryPattern, generate: (p: TapestryPattern) => Promise<string>): Promise<TapestryPattern> {
  if (!needsTapestryName(p)) return { ...p, title: p.title.trim() };
  const title = (await generate(p)).replace(/\s+/g, " ").trim().slice(0, 120);
  if (needsName(title)) throw new Error("Could not create a descriptive design name. Enter a title under Pattern and try again.");
  return { ...p, title, titleSource: "generated" };
}
