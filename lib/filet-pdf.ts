import type { jsPDF } from "jspdf";
import { brand, copyrightLine } from "./brand";
import { createKit, drawChart, INK, MUTED, paginate, planSections, PANEL, sectionMap, WHITE, num, type Cell, type ChartSpec, type Col, type Kit, type Paper, type RGB, type Tile } from "./craft-pdf";
import { BLOCK, chartSymbols, filetComplexity, filetStats, indexOf, gaugeText, rowRuns, runText, stitchKey, writtenRow, writtenRowText, termWords, usedStitches, verifyFilet, type FiletPattern, type Stitch } from "./filet";

// Filet crochet PDF in the cross-stitch infographic style: cover, before you begin, how the chart works, finished
// design, complete chart, enlarged working-chart sections (bottom-right first, with a locator), row guide table
// (OM/SB codes with tick boxes), written instructions table, finishing. Every row of text is checked against the chart
// before the PDF is made (verifyFilet), so the written rows can never disagree with the chart.
const SECTION_AREA = (k: Pick<Kit, "CW" | "H">) => ({ w: k.CW - 62, h: k.H - 114 });
export const planFiletPages = (p: Pick<FiletPattern, "width" | "height">, paper: Paper = "letter") => {
  const k = paper === "a4" ? { CW: 210 - 28, H: 297 } : { CW: 215.9 - 28, H: 279.4 };
  return planSections(p.width, p.height, SECTION_AREA(k));
};
const DIR = { rtl: "Right to left", ltr: "Left to right" } as const;

export function createFiletPdf(p: FiletPattern, { paper = "letter" as Paper, shop = brand().name } = {}): jsPDF {
  verifyFilet(p);
  const k = createKit({ paper, title: p.title, subject: "Filet crochet pattern", studio: shop });
  const { doc, M, CW, text, label, fill, box, wrap, lh, card, titledCard, table, rowHeight } = k;
  const s = filetStats(p), used = usedStitches(p), key = stitchKey(p.terms), { dc } = termWords(p.terms), plan = planSections(p.width, p.height, SECTION_AREA(k));
  const r1 = rowRuns(p, 1).runs[0].stitch, inch = (v: number) => (+v.toFixed(1)).toString();
  const firstSquare = r1 === "block" ? "a solid block" : r1 === "space" ? "an open mesh" : `a ${r1}`;
  // Sections side by side along Row 1, numbered from the right (where Row 1 starts).
  const band = plan.tiles.filter(t => t.row === 1).sort((a, b) => b.x - a.x).map(t => t.n);
  const sectionOrder = band.length > 1 ? ` Work every row all the way across before turning: odd rows run through the side-by-side chart sections right to left (${band.join(" → ")}), even rows left to right (${[...band].reverse().join(" → ")}); higher rows follow the same pattern in the sections above.` : "";
  const spec: ChartSpec = {
    width: p.width, height: p.height, startsRight: row => row % 2 === 1,
    colour: (col, row) => p.cells[indexOf(p, col, row)] === BLOCK ? INK : null,
    overlay: (d, x0, y0, c, t) => {
      const { lacets, bars } = chartSymbols(p), top = p.height - (t.row + t.h - 1), sx = x0 - (t.x - 1) * c, sy = y0 - top * c;
      d.saveGraphicsState(); d.rect(x0, y0, t.w * c, t.h * c, null); d.clip(); d.discardPath();
      d.setDrawColor(...INK); d.setLineCap("round");
      for (const [list, w] of [[lacets, 0.12], [bars, 0.16]] as const) { d.setLineWidth(Math.max(0.2, c * w)); for (const [a, b, cc, dd] of list) d.line(sx + a * c, sy + b * c, sx + cc * c, sy + dd * c); }
      d.setLineCap("butt"); d.restoreGraphicsState();
    },
  };
  const whole: Tile = { x: 1, row: 1, w: p.width, h: p.height };
  // The design alone (no grid): cover and preview.
  function artwork(x: number, y: number, w: number, h: number) {
    const c = Math.min(w / p.width, h / p.height), cw = p.width * c, ch = p.height * c, ax = x + (w - cw) / 2, ay = y + (h - ch) / 2;
    fill(WHITE, ax, ay, cw, ch);
    drawChartArt(k, spec, ax, ay, c);
    box(ax, ay, cw, ch, [120, 120, 114], 0.3);
    return { x: ax, y: ay, w: cw, h: ch };
  }
  // A stitch's chart symbol: square(s) in the chart style.
  function icon(st: Stitch, x: number, y: number, h: number) {
    const w = st === "lacet" || st === "bar" ? h * 2 : h;
    fill(st === "block" ? INK : WHITE, x, y, w, h); box(x, y, w, h, MUTED, 0.25);
    if (w > h) { doc.setDrawColor(...MUTED); doc.line(x + h, y, x + h, y + h); }
    doc.setDrawColor(...INK); doc.setLineWidth(h * 0.12); doc.setLineCap("round");
    if (st === "lacet") { doc.line(x + h * 0.12, y + h * 0.18, x + h, y + h * 0.85); doc.line(x + h, y + h * 0.85, x + h * 1.88, y + h * 0.18); }
    if (st === "bar") doc.line(x + h * 0.1, y + h / 2, x + h * 1.9, y + h / 2);
    doc.setLineCap("butt");
    return w;
  }
  // Chart key under every chart: symbol + "OM = Open mesh", and a reading note on the right.
  function legend(y: number, right: string) {
    fill(PANEL, M, y, CW, 10); let x = M + 4;
    for (const st of used) { x += icon(st, x, y + 3, 4) + 2; const t = `${key[st].code} = ${key[st].name}`; text(t, x, y + 6.3, { size: 8 }); x += k.width(t, 8) + 7; }
    if (x + k.width(right, 8, "sans", true) < k.pw() - M - 4) text(right, k.pw() - M - 4, y + 6.3, { size: 8, bold: true, align: "right" });
  }
  // A white card with a black title bar and a paragraph; returns its bottom.
  function noteCard(title: string, body: string, x: number, y: number, w: number) {
    const ls = wrap(body, w - 8, 8.8), h = 14 + ls.length * lh(8.8) + 2;
    const ty = titledCard(title, x, y, w, h); text(ls.join("\n"), x + 4, ty, { size: 8.8, color: [45, 45, 43] });
    return y + h;
  }
  const two: Col[] = [{ title: "Pattern details", w: 0.34 }, { title: "", w: 0.66 }];
  const details: Cell[][] = [
    [{ text: "Design size", bold: true }, `${p.width} meshes wide x ${p.height} rows high`],
    [{ text: "Finished size", bold: true }, `${inch(s.inches.width)}" x ${inch(s.inches.height)}" (${s.cm.width.toFixed(1)} x ${s.cm.height.toFixed(1)} cm) at the stated gauge`],
    [{ text: "Foundation chain", bold: true }, `Ch ${s.foundationChain} loosely`],
    [{ text: "Thread and hook", bold: true }, `${p.gauge.thread || "Crochet thread of your choice"} - ${p.gauge.hook || "hook to obtain gauge"}`],
    [{ text: "Skill level", bold: true }, filetComplexity(p).level],
    [{ text: "Terms", bold: true }, p.terms === "US" ? "US crochet terms (UK names in the key)" : "UK crochet terms (US names in the key)"],
  ];

  // ---------- Cover ----------
  k.page(); k.bg(); k.brand();
  {
    let ts = 24, tl = wrap(p.title, CW * 0.8, ts, "serif");
    while (tl.length > 2 && ts > 14) tl = wrap(p.title, CW * 0.8, --ts, "serif");
    const tw = CW * 0.84, tx = M + (CW - tw) / 2, th = 8.4 + details.reduce((n, r) => n + rowHeight(two, tw, r), 0);
    const tableTop = k.H - 20 - th, titleY = tableTop - 17 - (tl.length - 1) * ts * 0.3528 * 1.15;
    card(M - 2, 30, CW + 4, titleY - ts * 0.27 - 6 - 30);
    artwork(M + 4, 36, CW - 8, titleY - ts * 0.27 - 10 - 36);
    text(tl.join("\n"), k.pw() / 2, titleY, { size: ts, font: "serif", align: "center" });
    text("Filet Crochet Pattern - chart and written row guide", k.pw() / 2, tableTop - 7, { size: 10.5, align: "center" });
    table(tx, tableTop, tw, two, details, { highlight: [2] });
  }

  // ---------- Before you begin ----------
  k.page(); k.bg();
  let y = k.header("Before you begin", "Everything you need before making the foundation chain.");
  {
    const lw = 58, materials: Cell[][] = [
      [{ text: "Chart", bold: true }, `${p.width} meshes x ${p.height} rows - ${num(s.blocks)} solid blocks, ${num(s.spaces)} open meshes${s.lacets ? `, ${num(s.lacets)} lacets` : ""}${s.bars ? `, ${num(s.bars)} bars` : ""}`],
      [{ text: "Finished size", bold: true }, `${inch(s.inches.width)}" x ${inch(s.inches.height)}" (${s.cm.width.toFixed(1)} x ${s.cm.height.toFixed(1)} cm)`],
      [{ text: "Gauge", bold: true }, `${gaugeText(p.gauge)}, after blocking`],
      [{ text: "Thread", bold: true }, p.gauge.thread || "Crochet thread of your choice"],
      [{ text: "Hook", bold: true }, p.gauge.hook || "Hook to obtain gauge"],
      [{ text: "Thread needed", bold: true }, `About ${num(s.thread.yards)} yd (${num(s.thread.meters)} m)${s.thread.balls ? ` - ${s.thread.balls} ball${s.thread.balls > 1 ? "s" : ""} of ${s.thread.ballYards} yd` : ""}. Allow extra for your swatch.`],
    ], cols: Col[] = [{ title: "Materials and size", w: 0.3 }, { title: "", w: 0.7 }];
    const bottom = table(M + lw + 6, y, CW - lw - 6, cols, materials);
    const ty = titledCard("Foundation chain", M, y, lw, bottom - y);
    text(String(s.foundationChain), M + lw / 2, ty + (bottom - ty) / 2 - 2, { size: 44, font: "serif", align: "center" });
    text(`chains, worked loosely`, M + lw / 2, bottom - 13, { size: 8.5, bold: true, align: "center" });
    text(`(${p.width} meshes x 3) + ${s.foundationChain - 3 * p.width}`, M + lw / 2, bottom - 7.5, { size: 8, color: MUTED, align: "center" });
    y = bottom + 8;
  }
  y = noteCard("How to use this pattern", `This pattern uses a traditional 4-stitch ${dc} filet mesh. Each chart square is one filet unit: a white square is an open mesh, a black square is a solid block. Begin at the lower-right corner with Row 1, then read odd rows right to left and even rows left to right. Left-handed crocheters may reverse these directions. Edges: from Row 2 on, the turning chain stands in for the first ${dc}, so skip the edge stitch right below it, and work the last ${dc} of each row into the top of the previous row's turning chain.${sectionOrder} The charts, the row guide and the written instructions all show the same pattern, row for row - use whichever you prefer.`, M, y, CW) + 8;
  table(M, y, CW, [{ title: "Step", w: 0.1, align: "center" }, { title: "Before you start", w: 0.9 }], [
    [{ text: "1", bold: true }, "Work a filet swatch with your chosen thread and hook, then block it as you will the finished piece."],
    [{ text: "2", bold: true }, "Check your gauge. Use a smaller hook if the swatch is too large, or a larger hook if it is too small."],
    [{ text: "3", bold: true }, `Ch ${s.foundationChain} loosely. Row 1 begins with ${firstSquare}; the foundation is explained on the next page.`],
    [{ text: "4", bold: true }, `Use a row counter or tick off each row in the row guide. Every row has ${p.width} meshes (${3 * p.width + 1} stitches across).`],
  ], { minH: 9 });

  // ---------- How the chart works ----------
  k.page(); k.bg();
  y = k.header("How the chart works", used.length > 2 ? "Open meshes, solid blocks, lacets and bars form the design." : "Open meshes and solid blocks form the design.");
  {
    const gap = 6, cw = (CW - gap) / 2, ch = used.length > 2 ? 50 : 58;
    used.forEach((st, i) => {
      const x = M + (i % 2) * (cw + gap), yy = y + Math.floor(i / 2) * (ch + gap);
      card(x, yy, cw, ch);
      // Stitch diagram: dc posts with the mesh top / fill / lacet V / bar.
      const gx = x + 8, gy = yy + 7, gw = cw * 0.42, gh = ch * 0.34, posts = st === "lacet" || st === "bar" ? 3 : 5, step = gw / (posts - 1);
      doc.setDrawColor(...INK); doc.setLineWidth(0.8);
      for (let j = 0; j < posts; j++) if (!(posts === 3 && j === 1)) doc.line(gx + j * step, gy, gx + j * step, gy + gh);
      if (st === "space") doc.line(gx, gy + gh, gx + gw, gy + gh);
      if (st === "block") fill(INK, gx, gy + gh * 0.62, gw, gh * 0.38);
      if (st === "lacet") { doc.setLineWidth(0.6); doc.line(gx, gy + gh * 0.1, gx + gw / 2, gy + gh * 0.75); doc.line(gx + gw / 2, gy + gh * 0.75, gx + gw, gy + gh * 0.1); doc.line(gx, gy + gh, gx + gw, gy + gh); }
      if (st === "bar") { doc.setLineWidth(0.8); doc.line(gx, gy + gh * 0.1, gx + gw, gy + gh * 0.1); doc.line(gx, gy + gh, gx + gw, gy + gh); }
      // On the chart: the symbol as printed.
      const sx = x + cw * 0.62;
      text("On the chart", sx, gy + 3, { size: 7.5, color: MUTED });
      icon(st, sx, gy + 6, 9);
      text(`${key[st].code}`, sx + (st === "lacet" || st === "bar" ? 22 : 13), gy + 12.5, { size: 12, bold: true });
      const ty = gy + gh + 9;
      text(`${key[st].name} (${key[st].code})`, x + 8, ty, { size: 13, font: "serif" });
      text(wrap(key[st].how, cw - 16, 8.3).join("\n"), x + 8, ty + 5.5, { size: 8.3, color: [45, 45, 43] });
    });
    y += Math.ceil(used.length / 2) * (ch + gap) + 2;
  }
  y = noteCard("Stitch abbreviations", `ch = chain, ${dc} = ${termWords(p.terms).dcName}, sk = skip, st(s) = stitch(es), sp = space${used.includes("lacet") ? ", sc = single crochet" : ""}. ${termWords(p.terms).note} The turning chain counts as the first ${dc}.${used.length > 2 ? " Lacets and bars each cover 2 squares." : ""}`, M, y, CW) + 6;
  {
    const rows = [3, 2, 1].filter(r => r <= p.height);
    y = table(M, y, CW, [{ title: "Row", w: 0.2 }, { title: "Direction", w: 0.4 }, { title: "Where it starts", w: 0.4 }],
      rows.map(r => [{ text: r === 1 ? "Row 1 (start)" : `Row ${r}`, bold: true }, r % 2 ? "Right to left" : "Left to right", r % 2 ? "Right edge" : "Left edge"]), { highlight: [rows.length - 1] }) + 6;
    const body = `Row 1 begins with ${firstSquare}: ${writtenRow(p, 1).start}. This makes the first square. Continue across Row 1 following the chart or the written instructions. Foundation count: (${p.width} meshes x 3) + ${s.foundationChain - 3 * p.width} = ${s.foundationChain}.`;
    const ls = wrap(body, CW - 58, 8.8), h = Math.max(30, 14 + ls.length * lh(8.8));
    if (y + h < k.H - 16) {
      const ty = titledCard("Foundation", M, y, CW, h);
      text(`Ch ${s.foundationChain}`, M + 6, ty + 8, { size: 20, font: "serif" });
      text(ls.join("\n"), M + 52, ty, { size: 8.8, color: [45, 45, 43] });
    }
  }

  // ---------- Finished design ----------
  k.page(); k.bg();
  y = k.header("Finished design", "A clean picture of the motif without counting lines. Work from the numbered charts that follow.");
  {
    const ch = k.H - y - 40;
    card(M - 2, y, CW + 4, ch + 22);
    const art = artwork(M + 6, y + 6, CW - 12, ch - 6);
    text(p.title, k.pw() / 2, art.y + art.h + 10, { size: 14, font: "serif", align: "center" });
    text(`${p.width} meshes wide x ${p.height} rows high`, k.pw() / 2, art.y + art.h + 15.5, { size: 8.5, color: MUTED, align: "center" });
  }

  // ---------- Complete chart ----------
  k.page();
  y = k.header("Complete chart", plan.tiles.length > 1 ? "The full design on one page. Crochet from the enlarged chart sections that follow." : "The full design, every square numbered.");
  {
    const side = p.width <= p.height * 1.15, panelW = side ? 50 : 0, availW = CW - panelW - 22 - (side ? 6 : 0), availH = k.H - y - 44 - (side ? 0 : 44);
    const c = Math.min(availW / p.width, availH / p.height), x0 = M + 11 + (availW - p.width * c) / 2, y0 = y + 4;
    drawChart(k, spec, whole, x0, y0, c, {});
    const px = side ? k.pw() - M - panelW : M, py = side ? y0 : y0 + p.height * c + 14, pwid = side ? panelW : CW / 2 - 6;
    const read = wrap("A white square is an open mesh (OM); a black square is a solid block (SB). Heavier lines mark every 5 and 10 squares. Each row number sits on the side where that row starts.", pwid - 8, 8);
    const rh = 14 + read.length * lh(8) + 2;
    const ty = titledCard("How to read it", px, py, pwid, rh);
    text(read.join("\n"), px + 4, ty, { size: 8, color: [45, 45, 43] });
    if (plan.tiles.length > 1) {
      const my = side ? py + rh + 6 : py, mx = side ? px : M + CW / 2 + 6, mw = side ? panelW : CW / 2 - 6;
      const cell = Math.min(11, (mw - 8 - (plan.across - 1) * 1.2) / plan.across), mh = 18 + plan.down * (cell + 1.2);
      const ty2 = titledCard("Chart sections", mx, my, mw, mh);
      sectionMap(k, plan, mx + 4, ty2 - 3, 0, cell);
    }
    legend(k.H - 28, "Start bottom right - odd rows R to L, even rows L to R");
  }

  // ---------- Working chart sections ----------
  plan.tiles.forEach(t => {
    k.page();
    y = k.header(plan.tiles.length > 1 ? `Chart section ${t.n} of ${plan.tiles.length}` : "Working chart", `Columns ${t.x}–${t.x + t.w - 1} - Rows ${t.row}–${t.row + t.h - 1}${plan.tiles.length > 1 ? " - start with section 1 at the bottom right" : ""}`);
    fill(PANEL, M, y - 4, CW, 8.5);
    text("Each row number sits on the side where that row begins", M + 4, y + 1.6, { size: 8, bold: true });
    text("Odd rows: right to left - Even rows: left to right", k.pw() - M - 4, y + 1.6, { size: 8, align: "right" });
    const area = SECTION_AREA(k), c = plan.cell, x0 = M + 45 + (area.w - t.w * c) / 2, y0 = y + 12 + Math.max(0, (area.h - t.h * c) / 2);
    drawChart(k, spec, t, x0, y0, c);
    if (plan.tiles.length > 1) {
      const cell = Math.min(8.5, (26 - (plan.across - 1) * 1.2) / plan.across), mh = plan.down * (cell + 1.2), my = y0 + t.h * c / 2 - mh / 2;
      label("You are here", M, my - 3, { size: 7.5 });
      sectionMap(k, plan, M, my, t.n, cell);
    }
    legend(k.H - 28, "1 square = 1 filet unit");
  });

  // ---------- Row guide ----------
  {
    const rows = Array.from({ length: p.height }, (_, i) => i + 1);
    const cols: Col[] = [{ title: "Row", w: 0.08, align: "center" }, { title: "Direction", w: 0.17 }, { title: "Stitches in working order", w: 0.66 }, { title: "Done", w: 0.09, align: "center" }];
    const cells = (row: number): Cell[] => [{ text: String(row), bold: true }, DIR[rowRuns(p, row).direction], rowRuns(p, row).runs.map(r => `${r.count} ${key[r.stitch].code}`).join("  /  "), ""];
    const hOf = (row: number) => rowHeight(cols, CW, cells(row), 8.5, 7.5), avail = k.H - 36 - 8.4 - 30;
    for (const group of paginate(rows, hOf, avail, avail)) {
      k.page(); k.bg();
      y = k.header(`Row guide - Rows ${group[0]}–${group[group.length - 1]}`, `${used.map(st => `${key[st].code} = ${key[st].name.toLowerCase()}`).join(" - ")}. Work from Row 1 upward; tick each row when done.`);
      let ry = y + 8.4;
      const end = table(M, y, CW, cols, group.map(cells));
      for (const row of group) { const h = hOf(row); k.checkbox(M + CW * 0.955 - 1.8, ry + h / 2 - 1.8); ry += h; }
      text(`Odd rows right to left - even rows left to right.${used.length > 2 ? " Lacets and bars count per 2-square pair." : ""}`, k.pw() / 2, end + 6, { size: 8, color: MUTED, align: "center" });
    }
  }

  // ---------- Written instructions ----------
  {
    const rows = Array.from({ length: p.height }, (_, i) => i + 1), cols: Col[] = [{ title: "Row", w: 0.09, align: "center" }, { title: "Instructions", w: 0.91 }];
    const cells = (row: number): Cell[] => {
      const { direction } = rowRuns(p, row);
      return [{ text: String(row), bold: true }, `${DIR[direction]}. ${row === 1 ? `Ch ${s.foundationChain}; ` : ""}${writtenRowText(p, row)} ${row === p.height ? "Fasten off." : "Turn."}`];
    };
    const hOf = (row: number) => rowHeight(cols, CW, cells(row), 8.3, 7.5), avail = k.H - 36 - 8.4 - 32;
    for (const group of paginate(rows, hOf, avail, avail)) {
      k.page(); k.bg();
      y = k.header(`Written instructions - Rows ${group[0]}–${group[group.length - 1]}`, "Row-by-row directions for crocheters who prefer words to charts.");
      const end = table(M, y, CW, cols, group.map(cells), { size: 8.3 });
      text(`Each row's start makes its first square; "Then" lists the squares after it. OM = ch 2, sk 2, ${dc} in next st - SB = ${dc} in next 3 sts.`, k.pw() / 2, end + 6, { size: 8, color: MUTED, align: "center" });
    }
  }

  // ---------- Finishing ----------
  k.page(); k.bg();
  y = k.header("Finishing and blocking", "Blocking opens the mesh and brings the design into focus.");
  {
    const steps: [string, string][] = [
      ["Weave in ends", "Weave in all ends securely on the wrong side, taking care not to pull or distort the open meshes."],
      ["Wet block", "Soak the piece gently, press out the water without wringing, and pin it evenly to the finished size. Stretch slightly to open the meshes."],
      ["Dry completely", "Leave the piece pinned until fully dry. Remove the pins only when the mesh holds its shape; starch thread work for a crisp finish."],
    ], gap = 5, cw = (CW - 2 * gap) / 3, h = 16 + Math.max(...steps.map(([, b]) => wrap(b, cw - 8, 8.5).length)) * lh(8.5);
    steps.forEach(([a, b], i) => { const x = M + i * (cw + gap), ty = titledCard(`${i + 1}. ${a}`, x, y, cw, h); text(wrap(b, cw - 8, 8.5).join("\n"), x + 4, ty, { size: 8.5, color: [45, 45, 43] }); });
    y += h + 8;
  }
  y = noteCard("Designer's note", p.notes.trim() || "Filet crochet varies with thread and tension, so a small difference in finished size is perfectly normal. A careful blocking makes the biggest difference: take your time, open the meshes evenly, and let the pattern settle into shape.", M, y, CW) + 8;
  {
    const h = 60, ty = titledCard("Project notes", M, y, CW, h);
    for (let j = 1; j <= 5; j++) k.rule(M + 4, ty + j * 8.5, k.pw() - M - 4);
    y += h + 10;
  }
  text(wrap(`Digital pattern only. No physical item is included. © ${new Date().getFullYear()} ${shop}. ${copyrightLine(brand().url)}. Pattern files may not be redistributed or resold.`, CW, 8).join("\n"), k.pw() / 2, y, { size: 8, color: MUTED, align: "center" });

  k.footers();
  return doc;
}

// Blocks without grid lines (artwork preview), runs merged per row.
function drawChartArt(k: Kit, s: ChartSpec, x0: number, y0: number, c: number) {
  for (let row = s.height; row >= 1; row--) {
    const yy = (s.height - row) * c; let start = -1;
    for (let col = 1; col <= s.width + 1; col++) {
      const on = col <= s.width && s.colour(col, row) !== null;
      if (on && start < 0) start = col;
      if (!on && start >= 0) { k.fill(s.colour(start, row) as RGB, x0 + (start - 1) * c, y0 + yy, (col - start) * c + 0.02, c + 0.02); start = -1; }
    }
  }
  s.overlay?.(k.doc, x0, y0, c, { x: 1, row: 1, w: s.width, h: s.height });
}
