// Shop branding on PDFs, listing graphics and videos. SoraStitch unless the account sets its own in Settings → Branding;
// a pattern's own pdfSettings.shopName / shopUrl (e.g. an MCP argument) wins over both.
export type Brand = { name: string; url: string };
export const DEFAULT_BRAND: Brand = { name: "SoraStitch", url: "sorastitch.etsy.com" };
type AccountBrand = { name?: string | null; url?: string | null } | undefined;

// The browser sets this once from the signed-in session; the hosted MCP server reads the token's user per request.
let account: () => AccountBrand = () => undefined;
export const setBrandSource = (fn: () => AccountBrand) => { account = fn; };

export function brand(override?: { shopName?: string; shopUrl?: string }): Brand {
  const a = account(), name = override?.shopName?.trim() || a?.name?.trim() || DEFAULT_BRAND.name;
  return {
    // "sorastitch" typed any way is the default shop, spelled its own way (the made-by-me clip checks this name).
    name: name.toLowerCase() === DEFAULT_BRAND.name.toLowerCase() ? DEFAULT_BRAND.name : name,
    url: override?.shopUrl?.trim() || a?.url?.trim() || DEFAULT_BRAND.url,
  };
}
// "SoraStitch" -> "SORA STITCH", the tracked capitals used on covers.
export const brandLabel = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase();
export const copyrightLine = (url: string) => `For personal use only - ${url}`;

// Each shop's own look on listing images, covers, videos and PDFs, so two shops never share one template (Etsy links
// shops with identical custom graphics). SORA is the original look; FABLE (any shop named "Fable…", e.g. FableAndRow) is
// the shop's own banner look: navy on cream with mustard accents, Source Serif 4 Display + Lato, rounded cards, round
// stamps, mirrored hand photos. `mark`: small accents (ornament, stamps); `wordmark`: the name as set on images.
export type Theme = {
  id: "sora" | "fable";
  serif: string; sans: string; // canvas font stacks
  ink: string; soft: string; page: string; panel: string; card: string; bar: string; barInk: string; gold: string; stripe: string; accent: string;
  mark: string; wordmark?: string;
};
export const SORA_THEME: Theme = {
  id: "sora", serif: '"Cormorant Garamond", Georgia, serif', sans: "Manrope, sans-serif",
  ink: "#1d1d1b", soft: "#55554f", page: "#ffffff", panel: "#f2f2f1", card: "#ffffff", bar: "#151515", barInk: "#ffffff", gold: "#f6e7b8", stripe: "#f6f6f4", accent: "#151515", mark: "#151515",
};
export const FABLE_THEME: Theme = {
  id: "fable", serif: '"Source Serif Display", Georgia, serif', sans: "Lato, sans-serif",
  ink: "#1f3a68", soft: "#55657f", page: "#f8ede2", panel: "#f8ede2", card: "#fffaf4", bar: "#1f3a68", barInk: "#fffaf4", gold: "#f5deaa", stripe: "#fcf5ee", accent: "#1f3a68",
  mark: "#d39a2c", wordmark: "Fable & Row",
};
// SoraStitch's look is only for SoraStitch: every other shop gets the second look, with its own name as the wordmark.
export const themeFor = (shop: string) => {
  const name = shop.trim().toLowerCase();
  if (!name || name === DEFAULT_BRAND.name.toLowerCase()) return SORA_THEME;
  return /fable/i.test(name) ? FABLE_THEME : { ...FABLE_THEME, wordmark: undefined };
};
export const rgbOf = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
