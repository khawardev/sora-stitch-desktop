// next/font registers Manrope under a hashed family name, so canvas text asking for "Manrope" would fall back.
// Register the bundled Manrope files (and the Cormorant wordmark face) under plain names before drawing text on a canvas.
let loading: Promise<void> | null = null;
export function loadCanvasFonts(): Promise<void> {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return Promise.resolve();
  loading ??= Promise.all([
    ...[["Regular", "400"], ["Medium", "500"], ["SemiBold", "600"], ["Bold", "700"]].map(async ([name, weight]) => {
      document.fonts.add(await new FontFace("Manrope", `url(/fonts/Manrope-${name}.ttf)`, { weight }).load());
    }),
    // The wordmark face, for infographic and video headings (same family name as the site CSS).
    new FontFace("Cormorant Garamond", "url(/fonts/CormorantGaramond-Medium.ttf)", { weight: "500" }).load().then(face => { document.fonts.add(face); }),
    // Fable & Row's look (brand.ts FABLE_THEME). One face per family answers every weight asked for.
    ...[["Inter Tight Heading", "InterTight-Bold", "100 900"], ["Inter Tight", "InterTight-Medium", "100 500"], ["Inter Tight", "InterTight-Bold", "600 900"]].map(([family, file, weight]) =>
      new FontFace(family, `url(/fonts/${file}.ttf)`, { weight }).load().then(face => { document.fonts.add(face); })),
  ]).then(() => undefined, () => { loading = null; });
  return loading;
}
