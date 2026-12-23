# Builds public/fonts/SoraPixel.ttf and lib/fonts-pixel.ts (base64, for jsPDF) from lib/pixel-font.ts's 5x7 glyphs,
# so KDP headings look like stitched lettering. Run: node --import tsx -e "import('./lib/pixel-font.ts').then(m=>console.log(JSON.stringify(m.FONT_5X7)))" | python3 scripts/build-pixel-font.py
import base64, json, sys
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

PX, GAP = 100, 8  # one pixel = 100 units; a small gap between squares reads as stitches
glyphs = json.load(sys.stdin)
g = lambda s: s.split(" ")
# Printable ASCII and the extras kdp.ts's plain() keeps, which the stitch font lacks.
glyphs.update({
  '"': g("101 101 000 000 000 000 000"), "$": g("00100 01111 10100 01110 00101 11110 00100"), "%": g("11001 11010 00010 00100 01000 01011 10011"),
  "(": g("01 10 10 10 10 10 01"), ")": g("10 01 01 01 01 01 10"), "*": g("00000 10101 01110 11111 01110 10101 00000"),
  ";": g("00 00 01 00 01 01 10"), "<": g("0001 0010 0100 1000 0100 0010 0001"), "=": g("0000 0000 1111 0000 1111 0000 0000"),
  ">": g("1000 0100 0010 0001 0010 0100 1000"), "@": g("01110 10001 10111 10101 10111 10000 01110"), "[": g("11 10 10 10 10 10 11"),
  "\\": g("10000 10000 01000 00100 00010 00001 00001"), "]": g("11 01 01 01 01 01 11"), "^": g("00100 01010 10001 00000 00000 00000 00000"),
  "_": g("00000 00000 00000 00000 00000 00000 11111"), "`": g("10 01 00 00 00 00 00"), "{": g("001 010 010 100 010 010 001"),
  "|": g("1 1 1 1 1 1 1"), "}": g("100 010 010 001 010 010 100"), "~": g("00000 00000 01001 10110 00000 00000 00000"),
  "©": g("01110 10001 10111 10101 10111 10001 01110"), "·": g("0 0 0 1 0 0 0"), "×": g("00000 10001 01010 00100 01010 10001 00000"),
  "÷": g("00000 00100 00000 11111 00000 00100 00000"), "–": g("0000 0000 0000 1111 0000 0000 0000"), "—": g("000000 000000 000000 111111 000000 000000 000000"),
  "•": g("000 000 111 111 111 000 000"),
})

names, cmap, advance, outlines = [".notdef"], {}, {".notdef": (500, 0)}, {}
pen = TTGlyphPen(None); outlines[".notdef"] = pen.glyph()
for i, (ch, rows) in enumerate(glyphs.items()):
  name = f"g{i}"; names.append(name); cmap[ord(ch)] = name
  pen = TTGlyphPen(None)
  for y, row in enumerate(rows):
    for x, b in enumerate(row):
      if b != "1": continue
      x0, y0 = x * PX + GAP, (6 - y) * PX + GAP  # bottom row sits on the baseline
      x1, y1 = x0 + PX - 2 * GAP, y0 + PX - 2 * GAP
      pen.moveTo((x0, y0)); pen.lineTo((x0, y1)); pen.lineTo((x1, y1)); pen.lineTo((x1, y0)); pen.closePath()
  outlines[name] = pen.glyph()
  cols = [x for row in rows for x, b in enumerate(row) if b == "1"]
  advance[name] = ((len(rows[0]) + 1) * PX, min(cols) * PX + GAP if cols else 0)

fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(names); fb.setupCharacterMap(cmap); fb.setupGlyf(outlines)
fb.setupHorizontalMetrics(advance)
fb.setupHorizontalHeader(ascent=900, descent=-200)
fb.setupNameTable({"familyName": "Sora Pixel", "styleName": "Regular", "fullName": "Sora Pixel", "psName": "SoraPixel-Regular", "version": "Version 1.0"})
fb.setupOS2(sTypoAscender=900, sTypoDescender=-200, usWinAscent=900, usWinDescent=200, sCapHeight=700, sxHeight=500)
fb.setupPost(); fb.save("public/fonts/SoraPixel.ttf")

data = base64.b64encode(open("public/fonts/SoraPixel.ttf", "rb").read()).decode()
open("lib/fonts-pixel.ts", "w").write("// Sora Pixel: the 5x7 stitch lettering (lib/pixel-font.ts) as a TTF, embedded for jsPDF. Built by scripts/build-pixel-font.py.\n"
  f'export const PIXEL_FONT = "{data}";\n')
