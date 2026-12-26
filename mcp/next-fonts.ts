// Stands in for next/font/google outside Next (see node-env.ts), so lib/text-fonts.ts offers the editor's fonts here
// too: the same families, registered from mcp/fonts (Google Fonts, open licences).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GlobalFonts } from "@napi-rs/canvas";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fonts");
const face = (family: string) => {
  if (!GlobalFonts.registerFromPath(path.join(dir, `${family.replaceAll(" ", "")}.ttf`), family)) throw new Error(`mcp/fonts is missing ${family}.`);
  return ({ weight }: { weight: string }) => ({ style: { fontFamily: `"${family}"`, fontWeight: Number(weight) } });
};
export const Bebas_Neue = face("Bebas Neue"), Caveat = face("Caveat"), Courier_Prime = face("Courier Prime"), Dancing_Script = face("Dancing Script"), Great_Vibes = face("Great Vibes");
export const Lobster = face("Lobster"), Montserrat = face("Montserrat"), Pacifico = face("Pacifico"), Playfair_Display = face("Playfair Display"), Roboto_Slab = face("Roboto Slab");
