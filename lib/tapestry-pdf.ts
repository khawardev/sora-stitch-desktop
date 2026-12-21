import type { jsPDF } from "jspdf";
import { brand, copyrightLine } from "./brand";
import { createKit, drawChart, productSlug, hexRgb, MUTED, onColour, paginate, PANEL, planSections, sectionMap, WHITE, ZEBRA, num, type Cell, type ChartSpec, type Col, type Kit, type Paper, type RGB, type Tile } from "./craft-pdf";
import { allRows, complexity, foundationText, getPreset, hanging, turnText, indexOf, joins, joinText, YARN_NOTE, rowWord, runsText, tapestryStats, totals, verifyTapestry, type RowInfo, type TapestryPattern } from "./tapestry";

// The tapestry crochet pattern set, modelled on the reference files (Pattern Graph, Pattern Graph on several pages,
// Color Blocks, Written Instructions) and laid out in the cross-stitch infographic style: grey panel
// pages, centred headings, black-bar tables, and a chart symbol per colour so close shades never get mixed up. Every
// document runs verifyTapestry first, so the charts, colour blocks, written rows and totals describe the same stitches.
type Opts = { paper?: Paper; shop?: string };
export type TapestryDoc = "graph" | "graph-pages" | "color-blocks" | "written";
export const TAPESTRY_DOCS: { id: TapestryDoc; file: string; title: string }[] = [
  { id: "graph", file: "pattern-graph", title: "Pattern graph" },
  { id: "graph-pages", file: "pattern-graph-several-pages", title: "Pattern graph on several pages" },
  { id: "color-blocks", file: "color-blocks", title: "Color blocks" },
  { id: "written", file: "written-instructions", title: "Written instructions" },
];

function setup(p: TapestryPattern, subject: string, { paper = "a4", shop = brand().name }: Opts) {
  verifyTapestry(p);
  const k = createKit({ paper, title: `${p.title} - ${subject}`, subject, studio: shop });
  const rgb = p.palette.map(y => hexRgb(y.hex));
  const spec: ChartSpec = {
    width: p.width, height: p.height, colour: (col, row) => rgb[p.cells[indexOf(p, col, row)]],
    symbol: (col, row) => p.cells[indexOf(p, col, row)],
    startsRight: row => p.worked === "round" || row % 2 === 1,
    // Stitches are counted from the right edge, where Row 1 begins (as in the reference graph).
    colNumber: col => p.width - col + 1,
  };
  return { k, rgb, spec, s: tapestryStats(p), word: rowWord(p), shop };
}
const chainCount = (p: TapestryPattern) => p.worked === "round" ? p.width : p.width + 1;
const dirText = (r: Pick<RowInfo, "direction">) => r.direction === "rtl" ? "Right to left" : "Left to right";
const rowName = (word: string, r: RowInfo) => `${word} ${r.row} (${r.side})`;

// Cover preview: the chart with its stitch grid (no numbers or symbols).
function artwork(k: Kit, spec: ChartSpec, x: number, y: number, w: number, h: number) {
  const c = Math.min(w / spec.width, h / spec.height), ax = x + (w - spec.width * c) / 2, ay = y + (h - spec.height * c) / 2;
  drawChart(k, spec, { x: 1, row: 1, w: spec.width, h: spec.height }, ax, ay, c, { labels: false, symbols: false });
}
// Panel only: the rod and cord are extra; whole rows can shift the proportions slightly from the format's target.
const PANEL_ONLY = ", panel only (rod and cord not included)";
const formatRow = (p: TapestryPattern): Cell[][] => { const pr = getPreset(p.preset); return pr ? [[{ text: "Format", bold: true }, `${pr.label} - target ${pr.ratio.width}:${pr.ratio.height} panel, straight rectangular bottom (rounded to whole stitches and rows)`]] : []; };
function cover(k: Kit, p: TapestryPattern, spec: ChartSpec, s: ReturnType<typeof tapestryStats>, fileTitle: string) {
  const { M, CW, text, wrap, card, table, rowHeight } = k;
  k.page(); k.bg(); k.brand();
  const two: Col[] = [{ title: "Pattern details", w: 0.34 }, { title: "", w: 0.66 }], rows: Cell[][] = [
    [{ text: "Design size", bold: true }, `${p.width} stitches wide x ${p.height} ${rowWord(p).toLowerCase()}s high`],
    ...formatRow(p),
    [{ text: "Finished size", bold: true }, `${+s.inches.width.toFixed(1)}" x ${+s.inches.height.toFixed(1)}" (${s.cm.width.toFixed(1)} x ${s.cm.height.toFixed(1)} cm) at the stated gauge${PANEL_ONLY}`],
    [{ text: "Foundation chain", bold: true }, `Ch ${chainCount(p)}${p.worked === "round" ? " and join into a ring" : ""}`],
    [{ text: "Colours", bold: true }, `${p.palette.length} colours - ${p.palette.map(y => y.name).join(", ")}`],
    [{ text: "Stitch", bold: true }, `Single crochet, ${p.worked === "round" ? "worked in the round" : "worked flat"}, colours carried`],
    [{ text: "Skill level", bold: true }, complexity(p).text],
    [{ text: "Where to find", bold: true }, `${fileTitle === "Pattern graph" ? "This file" : `${productSlug(p.title, "tapestry-crochet")}-pattern-graph.pdf`}: complete chart p. 1, gauge and materials p. 3, technique p. 4, finishing and hanging p. 5`],
  ];
  let ts = 24, tl = wrap(p.title, CW * 0.8, ts, "serif");
  while (tl.length > 2 && ts > 14) tl = wrap(p.title, CW * 0.8, --ts, "serif");
  const tw = CW * 0.84, tx = M + (CW - tw) / 2, th = 8.4 + rows.reduce((n, r) => n + rowHeight(two, tw, r), 0);
  const tableTop = k.H - 20 - th, titleY = tableTop - 17 - (tl.length - 1) * ts * 0.3528 * 1.15;
  card(M - 2, 30, CW + 4, titleY - ts * 0.27 - 6 - 30);
  artwork(k, spec, M + 4, 36, CW - 8, titleY - ts * 0.27 - 10 - 36);
  text(tl.join("\n"), k.pw() / 2, titleY, { size: ts, font: "serif", align: "center" });
  text(`Crochet Tapestry Pattern - ${fileTitle}`, k.pw() / 2, tableTop - 7, { size: 10.5, align: "center" });
  table(tx, tableTop, tw, two, rows, { highlight: [2] });
}
// Colour key as a floss-palette table: swatch with its chart symbol, name, yarn, stitch count, yarn estimate.
function yarnKey(k: Kit, p: TapestryPattern, rgb: RGB[], s: ReturnType<typeof tapestryStats>, y: number, compact = false) {
  const cols: Col[] = compact
    ? [{ title: "Colour", w: 0.34 }, { title: "Yarn", w: 0.44 }, { title: "Stitches", w: 0.22, align: "right" }]
    : [{ title: "Colour", w: 0.3 }, { title: "Yarn", w: 0.34 }, { title: "Stitches", w: 0.14, align: "right" }, { title: "Approx. yarn", w: 0.22, align: "right" }];
  const rows: Cell[][] = p.palette.map((yarn, i) => [
    { rgb: rgb[i], sym: i, text: yarn.name, bold: true }, yarn.yarn || p.gauge.yarn || "Your choice of yarn", num(s.totals[i]),
    ...(compact ? [] : [`${num(s.yarn[i].yards)} yd / ${num(s.yarn[i].meters)} m`]),
  ]);
  rows.push([{ text: "Total", bold: true }, "", { text: num(s.stitches), bold: true }, ...(compact ? [] : [""])]);
  const bottom = k.table(k.M, y, k.CW, cols, rows);
  if (compact) return bottom;
  const ls = k.wrap(YARN_NOTE, k.CW, 7.5); k.text(ls.join("\n"), k.M, bottom + 4, { size: 7.5, color: MUTED });
  return bottom + 2 + ls.length * k.lh(7.5);
}
// Key under every chart: swatch + symbol + name, and a reading note.
function legend(k: Kit, p: TapestryPattern, rgb: RGB[], y: number, right: string) {
  const { M, CW, text } = k, items = p.palette.map(yy => 9 + k.width(yy.name, 8) + 6);
  const lines: number[][] = [[]]; let x = 0;
  items.forEach((w, i) => { if (x + w > CW - 8 && lines[lines.length - 1].length) { lines.push([]); x = 0; } lines[lines.length - 1].push(i); x += w; });
  const noteOwnLine = x + k.width(right, 8, "sans", true) + 8 > CW - 8, h = 4 + (lines.length + (noteOwnLine ? 1 : 0)) * 7;
  const top = y - h + 10;
  k.fill(PANEL, M, top, CW, h);
  lines.forEach((line, li) => { let lx = M + 4; for (const i of line) { k.swatch(rgb[i], lx, top + 2 + li * 7, 6.5, 6, i); text(p.palette[i].name, lx + 8, top + 6.3 + li * 7, { size: 8 }); lx += items[i]; } });
  text(right, k.pw() - M - 4, top + 6.3 + (noteOwnLine ? lines.length : lines.length - 1) * 7, { size: 8, bold: true, align: "right" });
}
const READ = (p: TapestryPattern) => p.worked === "round" ? "Every round right to left, RS facing" : "RS rows right to left - WS rows left to right";
function noteCard(k: Kit, title: string, body: string, y: number) {
  const ls = k.wrap(body, k.CW - 8, 8.8), h = 14 + ls.length * k.lh(8.8) + 2;
  const ty = k.titledCard(title, k.M, y, k.CW, h); k.text(ls.join("\n"), k.M + 4, ty, { size: 8.8, color: [45, 45, 43] });
  return y + h;
}
function foundationCard(k: Kit, p: TapestryPattern, y: number) {
  const ls = k.wrap(foundationText(p), k.CW - 58, 8.8), h = Math.max(30, 14 + ls.length * k.lh(8.8));
  if (y + h > k.H - 16) return y;
  const ty = k.titledCard("Foundation", k.M, y, k.CW, h);
  k.text(`Ch ${chainCount(p)}`, k.M + 6, ty + 8, { size: 20, font: "serif" });
  k.text(ls.join("\n"), k.M + 52, ty, { size: 8.8, color: [45, 45, 43] });
  return y + h;
}

// ---------- 1. Pattern graph ----------
export function createTapestryGraphPdf(p: TapestryPattern, o: Opts = {}): jsPDF {
  const { k, rgb, spec, s, word } = setup(p, "Pattern graph", o), { M, CW, text, table, titledCard } = k;
  // Page 1: the complete chart, so the buyer sees the whole design first; the cover and pattern follow.
  const wide = p.width > p.height * 1.25;
  k.page(wide ? "landscape" : "portrait");
  // The whole chart as large as the page allows (as in the reference graph): slim title, chart, one-line key.
  {
    const pw = k.pw(), top = 18, availW = pw - 2 * M - 26, availH = k.ph() - top - 34, c = Math.min(availW / p.width, availH / p.height), x0 = (pw - p.width * c) / 2;
    // Squares too small for symbols: call it an overview and point to the enlarged sections.
    text(`${p.title} - ${c < 2.2 ? "complete chart overview" : "complete pattern graph"}`, k.pw() / 2, 10, { size: 11, font: "serif", align: "center" });
    if (c < 2.2) text(`Squares are small at this size: print ${productSlug(p.title, "tapestry-crochet")}-pattern-graph-several-pages.pdf for enlarged sections.`, k.pw() / 2, 14.5, { size: 7.5, align: "center", color: MUTED });
    // Flat rows put their numbers on alternate sides, so every row fits a number once two rows clear the text.
    drawChart(k, spec, { x: 1, row: 1, w: p.width, h: p.height }, x0, top + 2, c, { rowEvery: (p.worked === "flat" ? 2 : 1) * c >= 1.6 ? 1 : 0 });
    legend(k, p, rgb, k.ph() - 24, `${READ(p)} - stitches counted from the right`);
  }
  cover(k, p, spec, s, "Pattern graph");
  // Before you begin
  k.page(); k.bg();
  let y = k.header("Before you begin", "Everything you need before making the foundation chain.");
  {
    const lw = 58, rows: Cell[][] = [
      [{ text: "Chart", bold: true }, `${p.width} stitches x ${p.height} ${word.toLowerCase()}s - ${num(s.stitches)} single crochet, ${num(s.colourChanges)} colour changes`],
      ...formatRow(p),
      [{ text: "Finished size", bold: true }, `${+s.inches.width.toFixed(1)}" x ${+s.inches.height.toFixed(1)}" (${s.cm.width.toFixed(1)} x ${s.cm.height.toFixed(1)} cm), estimated from the gauge${PANEL_ONLY}`],
      [{ text: "Gauge", bold: true }, `${+(p.gauge.stitchesPerInch * 4).toFixed(1)} sc and ${+(p.gauge.rowsPerInch * 4).toFixed(1)} rows = 4" (10 cm), colours carried. Suggested gauge - not tested with your yarn. Swatch first: work about 30 sc x 30 rows carrying a second colour, block and measure. More stitches than stated: use a larger hook; fewer: a smaller hook.`],
      [{ text: "Yarn", bold: true }, p.gauge.yarn || "Yarn of your choice"],
      [{ text: "Hook", bold: true }, p.gauge.hook ? `Suggested starting hook: ${p.gauge.hook}, or the size needed to obtain gauge (estimate, not tested with this yarn)` : "Hook to obtain gauge"],
    ];
    const bottom = table(M + lw + 6, y, CW - lw - 6, [{ title: "Materials and size", w: 0.3 }, { title: "", w: 0.7 }], rows);
    const ty = titledCard("Foundation chain", M, y, lw, bottom - y);
    text(String(chainCount(p)), M + lw / 2, ty + (bottom - ty) / 2 - 2, { size: 44, font: "serif", align: "center" });
    text(p.worked === "round" ? "chains, joined into a ring" : `chains (${p.width} sc + 1 to turn)`, M + lw / 2, bottom - 8, { size: 8, bold: true, align: "center" });
    y = bottom + 8;
  }
  text("Colour key", k.pw() / 2, y + 4, { size: 18, font: "serif", align: "center" }); y += 9;
  y = yarnKey(k, p, rgb, s, y) + 8;
  {
    const body = `This pattern is worked in single crochet. Start with the foundation colour; join each other colour at the start of the ${word.toLowerCase()} where it first appears (the instructions say "Join") and carry it through every ${word.toLowerCase()} after that. ${p.worked === "round" ? "Every round is worked right to left with the right side facing." : "Row 1 is a right-side (RS) row worked right to left from the lower-right corner; Row 2 is a wrong-side (WS) row worked left to right, and so on."} Each colour has its own symbol on the chart. The pattern graph, the graph on several pages, the colour blocks and the written instructions all show exactly the same stitches - use whichever you prefer.`;
    if (y + 14 + k.wrap(body, CW - 8, 8.8).length * k.lh(8.8) < k.H - 16) noteCard(k, "How to use this pattern", body, y);
  }
  // Technique
  k.page(); k.bg();
  y = k.header("How tapestry crochet works", "Single crochet, colour changes and carried yarn.");
  {
    const cards: [string, string, string][] = [
      ["Single crochet (sc)", "Every square is one sc", "Insert the hook, yarn over and pull up a loop (2 loops on hook), yarn over and pull through both loops. Work each sc over the carried strands so they are hidden inside the stitch."],
      ["Changing colour", "In the last yarn over", "Work the stitch before the new colour until 2 loops remain on the hook, then yarn over with the new colour and pull through. Complete the final yarn-over of the preceding stitch with the new colour, then work the next stitch in that colour."],
      ["Carrying yarn", "Hide the unused colours", "Join each colour at the start of the row where it first appears, then lay the colours not in use along the top of the row and crochet over them, to the end of the pattern. Keep the carried strands relaxed so the fabric does not pucker; give them a gentle tug every few stitches."],
      [p.worked === "round" ? "Working in the round" : "Turning", p.worked === "round" ? "Do not turn" : "Ch 1 and turn", p.worked === "round" ? "Join each round with a sl st to the first sc, ch 1 (does not count as a stitch) and work the next round with the right side facing." : `${turnText(p)} Bring all carried colours along to each new row.`],
    ], gap = 6, cw = (CW - gap) / 2, ch = 16 + 5 + Math.max(...cards.map(c => k.wrap(c[2], cw - 8, 8.5).length)) * k.lh(8.5);
    cards.forEach(([a, b, c], i) => {
      const x = M + (i % 2) * (cw + gap), yy = y + Math.floor(i / 2) * (ch + gap), ty = titledCard(`${i + 1}. ${a}`, x, yy, cw, ch);
      text(b, x + 4, ty, { size: 8.8, bold: true }); text(k.wrap(c, cw - 8, 8.5).join("\n"), x + 4, ty + 5.5, { size: 8.5, color: [45, 45, 43] });
    });
    y += 2 * (ch + gap) + 2;
  }
  y = noteCard(k, "Abbreviations", `ch = chain, sc = single crochet, sl st = slip stitch, st(s) = stitch(es), RS = right side, WS = wrong side. US terms (UK: sc = double crochet, dc). "(Colour) x 5" means 5 sc in that colour.`, y) + 6;
  {
    const rows = allRows(p).slice(0, 3).reverse();
    y = table(M, y, CW, [{ title: word, w: 0.25 }, { title: "Side facing", w: 0.25 }, { title: "Direction", w: 0.5 }],
      rows.map(r => [{ text: r.row === 1 ? `${word} 1 (start)` : `${word} ${r.row}`, bold: true }, r.side === "RS" ? "Right side (RS)" : "Wrong side (WS)", dirText(r)]), { highlight: [rows.length - 1] }) + 6;
  }
  foundationCard(k, p, y);
  finishing(k, p, o.shop ?? brand().name);
  k.footers();
  return k.doc;
}
function finishing(k: Kit, p: TapestryPattern, shop: string) {
  const { M, CW, text, titledCard, wrap, lh } = k;
  k.page(); k.bg();
  let y = k.header("Finishing and blocking", "A gentle block evens out the stitches and straightens the edges.");
  const steps: [string, string][] = [
    ["Weave in ends", "Weave in all tails on the wrong side, following the same colour where possible so nothing shows through."],
    ["Block", "Wet or steam block the piece, pinning it square to the finished size. Tapestry crochet tends to lean slightly; blocking straightens it."],
    p.worked === "flat" ? ["Hang", "Attach a wooden dowel along the top edge to display the panel as a wall hanging - see the assembly steps below."] : ["Display", "Add a backing fabric and edging for a bag, pillow or cushion cover."],
  ], gap = 5, cw = (CW - 2 * gap) / 3, h = 16 + Math.max(...steps.map(([, b]) => wrap(b, cw - 8, 8.5).length)) * lh(8.5);
  steps.forEach(([a, b], i) => { const x = M + i * (cw + gap), ty = titledCard(`${i + 1}. ${a}`, x, y, cw, h); text(wrap(b, cw - 8, 8.5).join("\n"), x + 4, ty, { size: 8.5, color: [45, 45, 43] }); });
  y += h + 8;
  if (p.worked === "flat") {
    const hg = hanging(p), col = p.palette[hg.colour].name, cm = (n: number) => Math.round(n * 2.54);
    y = noteCard(k, "Wall-hanging assembly", `You will need: a wooden dowel 3/8" (10 mm) thick and ${hg.rod}" (${cm(hg.rod)} cm) long (about ${+hg.overhang.toFixed(1)}" (${(hg.overhang * 2.54).toFixed(1)} cm) showing at each side of the estimated ${+(hg.rod - 2 * hg.overhang).toFixed(1)}" panel), ${hg.cord}" (${cm(hg.cord)} cm) of cord or matching yarn for hanging, about ${hg.yards} yd of ${col} (included in the yarn estimate) and a tapestry needle. 1. Block the panel first. 2. Lay the dowel along the top edge on the wrong side, centred, with about ${+hg.overhang.toFixed(1)}" showing at each end. 3. With ${col}, whipstitch over the dowel through every stitch of the last ${rowWord(p).toLowerCase()}, keeping the wraps even so the edge hangs straight. Weave in the ends. 4. Tie the cord to both ends of the dowel with a secure knot. 5. Optional: a second dowel along the foundation edge keeps the panel flat, or add a fringe. These extras need another dowel and extra yarn that are not in the yarn estimate.`, y) + 8;
  }
  y = noteCard(k, "Designer's note", p.notes.trim() || "Tension varies from maker to maker, so a small difference in finished size is perfectly normal. Keep the carried strands relaxed and check your edges every few rows - an even tension makes the picture crisp.", y) + 8;
  const nh = 60, ty = titledCard("Project notes", M, y, CW, nh);
  for (let j = 1; j <= 5; j++) k.rule(M + 4, ty + j * 8.5, k.pw() - M - 4);
  y += nh + 10;
  text(wrap(`Digital pattern only. No physical item is included. © ${new Date().getFullYear()} ${shop}. ${copyrightLine(brand().url)}. Pattern files may not be redistributed or resold.`, CW, 8).join("\n"), k.pw() / 2, y, { size: 8, color: MUTED, align: "center" });
}

// ---------- 2. Pattern graph on several pages ----------
export function createTapestryGraphPagesPdf(p: TapestryPattern, o: Opts = {}): jsPDF {
  const { k, rgb, spec, s } = setup(p, "Pattern graph on several pages", o), { M, CW, text, label, fill } = k;
  const area = { w: CW - 62, h: k.H - 114 }, plan = planSections(p.width, p.height, area);
  cover(k, p, spec, s, "Pattern graph on several pages");
  // Overview with the sections outlined, as on the cross-stitch pattern map.
  k.page();
  let y = k.header("Pattern map", `The whole design in ${plan.tiles.length} section${plan.tiles.length > 1 ? "s" : ""} (${plan.across} across x ${plan.down} down). Start with section 1, at the bottom right. Work across the full panel width on every ${rowWord(p).toLowerCase()}: the sections are parts of one continuous chart, not separate panels. ${p.worked === "round" ? "Read the sections of every round from right to left." : "On odd rows, read the sections from right to left; on even rows, from left to right."}`);
  {
    const availW = CW - 20, availH = k.H - y - 50, c = Math.min(availW / p.width, availH / p.height), x0 = (k.pw() - p.width * c) / 2, y0 = y + 4;
    drawChart(k, spec, { x: 1, row: 1, w: p.width, h: p.height }, x0, y0, c, { labels: false, faded: true });
    for (const t of plan.tiles) {
      const x = x0 + (t.x - 1) * c, yy = y0 + (p.height - (t.row + t.h - 1)) * c, w = t.w * c, h = t.h * c;
      k.doc.setDrawColor(190, 40, 40); k.doc.setLineWidth(0.4); k.doc.rect(x, yy, w, h);
      const lw = Math.min(14, w * 0.7), lh = Math.min(9, h * 0.6);
      fill(WHITE, x + (w - lw) / 2, yy + (h - lh) / 2, lw, lh);
      text(String(t.n), x + w / 2, yy + h / 2 + lh * 0.2, { size: Math.min(14, lh * 1.6), bold: true, align: "center" });
    }
    legend(k, p, rgb, k.H - 28, "Each section continues exactly where its neighbour ends");
  }
  for (const t of plan.tiles) {
    k.page();
    const stitchFrom = p.width - (t.x + t.w - 1) + 1, stitchTo = p.width - t.x + 1;
    y = k.header(plan.tiles.length > 1 ? `Graph section ${t.n} of ${plan.tiles.length}` : "Pattern graph", `Stitches ${stitchFrom}–${stitchTo} - ${rowWord(p)}s ${t.row}–${t.row + t.h - 1}`);
    fill(PANEL, M, y - 4, CW, 8.5);
    text("Each row number sits on the side where that row begins", M + 4, y + 1.6, { size: 8, bold: true });
    text(p.worked === "round" ? "All rounds: right to left" : "RS (odd) rows: right to left - WS (even) rows: left to right", k.pw() - M - 4, y + 1.6, { size: 8, align: "right" });
    const c = plan.cell, x0 = M + 45 + (area.w - t.w * c) / 2, y0 = y + 12 + Math.max(0, (area.h - t.h * c) / 2);
    drawChart(k, spec, t as Tile, x0, y0, c);
    if (plan.tiles.length > 1) {
      const cell = Math.min(8.5, (26 - (plan.across - 1) * 1.2) / plan.across), my = y0 + t.h * c / 2 - plan.down * (cell + 1.2) / 2;
      label("You are here", M, my - 3, { size: 7.5 });
      sectionMap(k, plan, M, my, t.n, cell);
    }
    legend(k, p, rgb, k.H - 28, "1 square = 1 sc");
  }
  k.footers();
  return k.doc;
}

// ---------- 3. Colour blocks ----------
export function createTapestryColorBlocksPdf(p: TapestryPattern, o: Opts = {}): jsPDF {
  const { k, rgb, spec, s, word } = setup(p, "Color blocks", o), { M, CW, text, fill, box } = k;
  cover(k, p, spec, s, "Color blocks");
  const BH = 6.4, GAP = 1, LX = M + 34, RX = k.pw() - M - 9, size = 7.8, PAD = 1.6;
  const boxW = (n: number) => Math.max(7, k.width(String(n), size, "sans", true) + 3);
  const j = joins(p), joinLines = (r: RowInfo) => j[r.row - 1].length ? k.wrap(`Join ${j[r.row - 1].join(", ")}`, LX - M - 4, 6.8, "sans", true) : [];
  // Lays out one row's boxes, wrapping; returns positions and height.
  const layout = (r: RowInfo) => {
    const out: { x: number; line: number; w: number; run: RowInfo["runs"][number] }[] = []; let x = LX, line = 0;
    for (const run of r.runs) { const w = boxW(run.count); if (x + w > RX) { x = LX; line++; } out.push({ x, line, w, run }); x += w + GAP; }
    return { boxes: out, h: Math.max((line + 1) * (BH + GAP) - GAP + 2 * PAD, joinLines(r).length ? 10.4 + joinLines(r).length * 3.2 : 0) };
  };
  // One zebra table row: row name + direction, the colour boxes, a tick box.
  const drawRow = (r: RowInfo, y: number, zebra: boolean) => {
    const L = layout(r);
    fill(zebra ? ZEBRA : WHITE, M, y, CW, L.h);
    text(rowName(word, r), M + 2.5, y + PAD + BH / 2 - 0.2, { size: 8, bold: true });
    text(dirText(r), M + 2.5, y + PAD + BH / 2 + 3.2, { size: 6.8, color: MUTED });
    const jl = joinLines(r); if (jl.length) text(jl.join("\n"), M + 2.5, y + PAD + BH / 2 + 6.6, { size: 6.8, bold: true });
    for (const b of L.boxes) {
      const by = y + PAD + b.line * (BH + GAP), c = rgb[b.run.colour];
      fill(c, b.x, by, b.w, BH); box(b.x, by, b.w, BH, [110, 110, 106], 0.2);
      text(String(b.run.count), b.x + b.w / 2, by + BH / 2 + 1.3, { size, bold: true, color: onColour(c), align: "center" });
    }
    k.checkbox(RX + 3.5, y + L.h / 2 - 1.8);
    return L.h;
  };
  const headBar = (y: number) => { k.bar(M, y, CW, 8.4); text(word, M + 2.5, y + 5.5, { size: 8.5, bold: true, color: WHITE }); text("Colour blocks in working order (number = sc in that colour)", LX, y + 5.5, { size: 8.5, bold: true, color: WHITE }); text("Done", k.pw() - M - 2.5, y + 5.5, { size: 8.5, bold: true, color: WHITE, align: "right" }); return y + 8.4; };
  // How to read
  k.page(); k.bg();
  let y = k.header("How to read the colour blocks", "Each box is a run of stitches in one colour.");
  y = noteCard(k, "Reading a line", `Every line is one ${word.toLowerCase()}. Work the boxes in order from left to right on the page: the colour of the box is the yarn to use, the number inside is how many single crochet to work in that colour. The direction under the ${word.toLowerCase()} name is the way you travel across the chart (${READ(p).toLowerCase()}). Where a ${word.toLowerCase()} says "Join", add that colour at the start of the ${word.toLowerCase()} and carry it to the end of the pattern. If the boxes wrap onto another printed line, continue the same ${word.toLowerCase()}: ${p.worked === "round" ? "join" : "turn"} only after the full ${p.width} sc. Tick the box at the end of each ${word.toLowerCase()} when it is done.`, y) + 6;
  text(`Example - your first ${word.toLowerCase()}s`, k.pw() / 2, y + 4, { size: 14, font: "serif", align: "center" }); y += 8;
  y = headBar(y);
  allRows(p).slice(0, 3).forEach((r, i) => { y += drawRow(r, y, i % 2 === 1); });
  y += 8;
  text("Colour key", k.pw() / 2, y + 4, { size: 18, font: "serif", align: "center" }); y += 9;
  y = yarnKey(k, p, rgb, s, y) + 8;
  foundationCard(k, p, y);
  // Rows
  const rows = allRows(p), avail = k.H - 36 - 8.4 - 30;
  for (const group of paginate(rows, r => layout(r).h, avail, avail)) {
    k.page(); k.bg();
    y = k.header(`Colour blocks - ${word}s ${group[0].row}–${group[group.length - 1].row}`, `Work each line box by box. ${READ(p)}.`);
    y = headBar(y);
    group.forEach((r, i) => { y += drawRow(r, y, i % 2 === 1); });
    legend(k, p, rgb, k.H - 26, "Number = stitches in that colour");
  }
  // Totals
  k.page(); k.bg();
  y = k.header("Stitch totals", "Use these to check your count and your yarn.");
  yarnKey(k, p, rgb, s, y);
  k.footers();
  return k.doc;
}

// ---------- 4. Written instructions ----------
export function createTapestryWrittenPdf(p: TapestryPattern, o: Opts = {}): jsPDF {
  const { k, rgb, spec, s, word } = setup(p, "Written instructions", o), { M, CW, text, table, rowHeight } = k;
  cover(k, p, spec, s, "Written instructions");
  k.page(); k.bg();
  let y = k.header("Before you begin", "Colour key, foundation and how the rows are written.");
  y = yarnKey(k, p, rgb, s, y) + 8;
  y = noteCard(k, "How the rows are written", `Each ${word.toLowerCase()} lists its colours in working order: "(${p.palette[0].name}) x 5" means work 5 sc in ${p.palette[0].name}. RS / WS is the side facing you, and the direction is the way you travel across the chart (${READ(p).toLowerCase()}). Every ${word.toLowerCase()} adds up to ${p.width} sc.`, y) + 8;
  foundationCard(k, p, y);
  const cols: Col[] = [{ title: word, w: 0.15 }, { title: "Instructions", w: 0.76 }, { title: "Done", w: 0.09, align: "center" }];
  const j = joins(p), cells = (r: RowInfo): Cell[] => [{ text: `${rowName(word, r)}\n${dirText(r)}`, bold: true }, `${joinText(j[r.row - 1])}${runsText(p, r.runs)}${r.row === p.height ? ". Fasten off." : ""}`, ""];
  const hOf = (r: RowInfo) => rowHeight(cols, CW, cells(r), 8.3, 10), rows = allRows(p), avail = k.H - 36 - 8.4 - 30;
  for (const group of paginate(rows, hOf, avail, avail)) {
    k.page(); k.bg();
    y = k.header(`Written instructions - ${word}s ${group[0].row}–${group[group.length - 1].row}`, "Colours in working order; numbers are single crochet.");
    let ry = y + 8.4;
    y = table(M, y, CW, cols, group.map(cells), { size: 8.3, minH: 10 });
    for (const r of group) { const h = hOf(r); k.checkbox(M + CW * 0.955 - 1.8, ry + h / 2 - 1.8); ry += h; }
  }
  const t = totals(p), line = p.palette.map((yy, i) => `(${yy.name}) x ${num(t[i])}`).join(", ");
  if (y > k.H - 40) { k.page(); k.bg(); y = k.header("Stitch totals"); } else y += 6;
  text(k.wrap(`Total: ${line}`, CW, 8.5, "sans", true).join("\n"), M, y + 4, { size: 8.5, bold: true });
  k.footers();
  return k.doc;
}

export function tapestryPdf(id: TapestryDoc, p: TapestryPattern, o: Opts = {}): jsPDF {
  return id === "graph" ? createTapestryGraphPdf(p, o) : id === "graph-pages" ? createTapestryGraphPagesPdf(p, o) : id === "color-blocks" ? createTapestryColorBlocksPdf(p, o) : createTapestryWrittenPdf(p, o);
}
