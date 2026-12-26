// Shop branding on PDFs, listing graphics and videos. SoraStitch unless the account sets its own in Settings → Branding;
// a pattern's own pdfSettings.shopName / shopUrl (e.g. an MCP argument) wins over both.
export type Brand = { name: string; url: string };
export const DEFAULT_BRAND: Brand = { name: "SoraStitch", url: "sorastitch.etsy.com" };
// The shops built into the sidebar's shop menu.
export const SHOPS: Brand[] = [DEFAULT_BRAND, { name: "Fable & Row", url: "fableandrow.etsy.com" }];
// "Fable and Row", "FableAndRow" and "Fable & Row" are one shop.
const shopKey = (name: string) => name.toLowerCase().replace(/&/g, "and").replace(/[^\p{L}\p{N}]/gu, "");
export const builtInShop = (name: string) => SHOPS.find(s => shopKey(s.name) === shopKey(name));
// Fable & Row lists without our Etsy SEO text, so its exports never need an AI key.
export const writesSeo = (shop: string) => builtInShop(shop) !== SHOPS[1];
type AccountBrand = { name?: string | null; url?: string | null } | undefined;

// The browser sets this once from the signed-in session; the hosted MCP server reads the token's user per request.
let account: () => AccountBrand = () => undefined;
export const setBrandSource = (fn: () => AccountBrand) => { account = fn; };

export function brand(override?: { shopName?: string; shopUrl?: string }): Brand {
  const a = account(), own = a?.name?.trim() || DEFAULT_BRAND.name, name = override?.shopName?.trim() || own, known = builtInShop(name);
  // The account's link belongs to the account's shop: a built-in shop picked by name brings its own link instead.
  const accountUrl = !known || shopKey(own) === shopKey(name) ? a?.url?.trim() : "";
  return {
    // A built-in shop typed any way is spelled its own way (the made-by-me clip checks this name).
    name: known?.name ?? name,
    url: override?.shopUrl?.trim() || accountUrl || known?.url || DEFAULT_BRAND.url,
  };
}
// "SoraStitch" -> "SORA STITCH", the tracked capitals used on covers.
export const brandLabel = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase();
export const copyrightLine = (url: string) => `For personal use only - ${url}`;

// Each shop's own look on listing images, covers, videos and PDFs, so two shops never share one template (Etsy links
// shops with identical custom graphics). SORA is the original look; FABLE (any shop named "Fable…", e.g. FableAndRow) is
// its own grid look (listing-grid.ts): navy Inter Tight on white, thin rules, one mustard highlight, mirrored hand photos.
// Its "serif" slot (headings) is the bold cut. `mark`: small accents (stamps); `wordmark`: the name as set on images.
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
  id: "fable", serif: '"Inter Tight Heading", sans-serif', sans: '"Inter Tight", sans-serif',
  ink: "#14264a", soft: "#56627a", page: "#ffffff", panel: "#ffffff", card: "#ffffff", bar: "#14264a", barInk: "#ffffff", gold: "#f5c64a", stripe: "#ffffff", accent: "#14264a",
  mark: "#14264a", wordmark: "Fable & Row",
};
// SoraStitch's look is only for SoraStitch: every other shop gets the second look, with its own name as the wordmark.
export const themeFor = (shop: string) => {
  const name = shop.trim().toLowerCase();
  if (!name || name === DEFAULT_BRAND.name.toLowerCase()) return SORA_THEME;
  return /fable/i.test(name) ? FABLE_THEME : { ...FABLE_THEME, wordmark: undefined };
};
export const rgbOf = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
