import type { CustomStyle } from "./design-inspiration";
import { isCustomStyleId } from "./design-inspiration";
// Styles created from inspiration images live in this browser, like the rest of the Ideas drafts.
const KEY = "sorastitch-custom-styles-v1";
export function loadCustomStyles(): CustomStyle[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(saved) ? saved.filter(s => s && isCustomStyleId(s.id) && typeof s.label === "string" && typeof s.guidance === "string" && typeof s.style === "string" && typeof s.rules === "string" && typeof s.thumbnail === "string") : [];
  } catch { return []; }
}
export function saveCustomStyles(styles: CustomStyle[]) {
  localStorage.setItem(KEY, JSON.stringify(styles));
}
export function customStyleId(label: string) {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "style";
  return `custom-${slug}-${Date.now().toString(36)}` as const;
}
