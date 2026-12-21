import { FONT_3X5, FONT_5X7 } from "./pixel-font";
import { pixelTextMask, type TextMask } from "./text-pattern";
import { rasterizeText } from "./text-raster";
import { Bebas_Neue, Caveat, Courier_Prime, Dancing_Script, Great_Vibes, Lobster, Montserrat, Pacifico, Playfair_Display, Roboto_Slab } from "next/font/google";

// Lettering fonts for the text generator. next/font hashes family names, so canvas text uses `style.fontFamily`.
// next/font needs literal options and one module-level const per call.
const pacifico = Pacifico({ subsets: ["latin"], weight: "400", display: "swap" });
const dancing = Dancing_Script({ subsets: ["latin"], weight: "700", display: "swap" });
const vibes = Great_Vibes({ subsets: ["latin"], weight: "400", display: "swap" });
const lobster = Lobster({ subsets: ["latin"], weight: "400", display: "swap" });
const caveat = Caveat({ subsets: ["latin"], weight: "700", display: "swap" });
const playfair = Playfair_Display({ subsets: ["latin"], weight: "700", display: "swap" });
const slab = Roboto_Slab({ subsets: ["latin"], weight: "700", display: "swap" });
const bebas = Bebas_Neue({ subsets: ["latin"], weight: "400", display: "swap" });
const montserrat = Montserrat({ subsets: ["latin"], weight: "700", display: "swap" });
const courier = Courier_Prime({ subsets: ["latin"], weight: "700", display: "swap" });
export type TextFont = { id: string; label: string; family?: string; weight?: number; pixel?: "5x7" | "3x5" };
const font = (id: string, label: string, f: { style: { fontFamily: string; fontWeight?: number } }): TextFont => ({ id, label, family: f.style.fontFamily, weight: f.style.fontWeight ?? 400 });
export const TEXT_FONTS: TextFont[] = [
  { id: "pixel5", label: "Pixel 5×7 (crisp, small)", pixel: "5x7" },
  { id: "pixel3", label: "Pixel 3×5 (tiny, capitals)", pixel: "3x5" },
  font("slab", "Roboto Slab", slab),
  font("playfair", "Playfair Display", playfair),
  font("montserrat", "Montserrat", montserrat),
  font("bebas", "Bebas Neue", bebas),
  font("courier", "Courier Prime", courier),
  font("pacifico", "Pacifico", pacifico),
  font("lobster", "Lobster", lobster),
  font("dancing", "Dancing Script", dancing),
  font("caveat", "Caveat (handwriting)", caveat),
  font("vibes", "Great Vibes", vibes),
];

// Browser only: the stitch mask for `text` in `font` (loading the web font first). Height is capital height in squares;
// pixel fonts snap it to whole font pixels.
export type TextOptions = { height: number; thickness: number; letterSpacing: number; lineSpacing: number };
// Below this many squares an outline font has too few squares to keep its shapes, so the hand-drawn 5×7 pixel font is
// used instead: it is designed square by square and stays legible.
export const MIN_OUTLINE_HEIGHT = 10;
export async function fontTextMask(text: string, font: TextFont, o: TextOptions): Promise<TextMask> {
  // Under 7 squares only the 3×5 pixel font fits; under MIN_OUTLINE_HEIGHT outline fonts become the 5×7 pixel font.
  if (o.height < 7) font = TEXT_FONTS[1];
  else if (!font.pixel && o.height < MIN_OUTLINE_HEIGHT) font = TEXT_FONTS[0];
  if (font.pixel) {
    const rows = font.pixel === "3x5" ? 5 : 7;
    return pixelTextMask(text, font.pixel === "3x5" ? FONT_3X5 : FONT_5X7, rows, Math.max(1, Math.round(o.height / rows)), 1 + o.letterSpacing, o.lineSpacing);
  }
  await document.fonts.load(`${font.weight} ${o.height * 12}px ${font.family}`, text);
  return rasterizeText(text, font.family!, font.weight ?? 400, o.height, o.thickness, o.letterSpacing, o.lineSpacing);
}
