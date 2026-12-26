// Machine embroidery files (Janome .jef): read the stitches and threads, then draw them as sewn thread, all at once
// (listing image, transparent PNG) or stitch by stitch (the stitch-out video). Shared by the Embroidery page and MCP.
import { brand, themeFor } from "./brand";
import { createGrid, GRID_WALL } from "./listing-grid";

export type EmbroideryThread = { rgb: [number, number, number]; name: string; code: string };
// One needle position in 0.1 mm (y down). `jump` means the needle moves there without sewing.
export type EmbroideryStitch = { x: number; y: number; color: number; jump: boolean };
export type EmbroideryDesign = { threads: EmbroideryThread[]; stitches: EmbroideryStitch[]; bounds: { left: number; top: number; width: number; height: number }; stitchCount: number };

// Janome's thread chart, by the index a .jef stores (1-based). Colour data from pyembroidery (MIT).
const JEF_THREADS: [string, string, string][] = [["000000","Black","002"],["ffffff","White","001"],["ffff17","Yellow","204"],["ff6600","Orange","203"],["2f5933","Olive Green","219"],["237336","Green","226"],["65c2c8","Sky","217"],["ab5a96","Purple","208"],["f669a0","Pink","201"],["ff0000","Red","225"],["b1704e","Brown","214"],["0b2f84","Blue","207"],["e4c35d","Gold","003"],["481a05","Dark Brown","205"],["ac9cc7","Pale Violet","209"],["fcf294","Pale Yellow","210"],["f999b7","Pale Pink","211"],["fab381","Peach","212"],["c9a480","Beige","213"],["970533","Wine Red","215"],["a0b8cc","Pale Sky","216"],["7fc21c","Yellow Green","218"],["e5e5e5","Silver Gray","220"],["889b9b","Gray","221"],["98d6bd","Pale Aqua","227"],["b2e1e3","Baby Blue","228"],["368ba0","Powder Blue","229"],["4f83ab","Bright Blue","230"],["386a91","Slate Blue","231"],["071650","Navy Blue","232"],["f999a2","Salmon Pink","233"],["f9676b","Coral","234"],["e3311f","Burnt Orange","235"],["e2a188","Cinnamon","236"],["b59474","Umber","237"],["e4cf99","Blond","238"],["ffcb00","Sunflower","239"],["e1add4","Orchid Pink","240"],["c3007e","Peony Purple","241"],["80004b","Burgundy","242"],["540571","Royal Purple","243"],["b10525","Cardinal Red","244"],["cae0c0","Opal Green","245"],["899856","Moss Green","246"],["5c941a","Meadow Green","247"],["003114","Dark Green","248"],["5dae94","Aquamarine","249"],["4cbf8f","Emerald Green","250"],["007772","Peacock Green","251"],["595b61","Dark Gray","252"],["fffff2","Ivory White","253"],["b15818","Hazel","254"],["cb8a07","Toast","255"],["986c80","Salmon","256"],["98692d","Cocoa Brown","257"],["4d3419","Sienna","258"],["4c330b","Sepia","259"],["33200a","Dark Sepia","260"],["523a97","Violet Blue","261"],["0d217e","Blue Ink","262"],["1e77ac","Sola Blue","263"],["b2dd53","Green Dust","264"],["f33689","Crimson","265"],["de649e","Floral Pink","266"],["984161","Wine","267"],["4c5612","Olive Drab","268"],["4c881f","Meadow","269"],["e4de79","Mustard","270"],["cb8a1a","Yellow Ocher","271"],["cba21c","Old Gold","272"],["ff9805","Honey Dew","273"],["fcb257","Tangerine","274"],["ffe505","Canary Yellow","275"],["f0331f","Vermilion","202"],["1a842d","Bright Green","206"],["386cae","Ocean Blue","222"],["e3c4b4","Beige Gray","223"],["e3ac81","Bamboo","224"]];
const hexRgb = (h: string) => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];

// Header: stitch data offset (int32), colour count at byte 24, one int32 thread index per colour from byte 116.
// Stitches: signed byte pairs (dx, dy, y up); 0x80 starts a command: 0x01 colour change, 0x02 jump, 0x10 end.
export function parseJef(bytes: Uint8Array): EmbroideryDesign {
  if (bytes.length < 120) throw new Error("This is not a .jef embroidery file.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), offset = view.getInt32(0, true), colors = view.getInt32(24, true);
  if (offset < 116 || offset >= bytes.length || colors < 1 || colors > 256 || 116 + colors * 4 > offset) throw new Error("This .jef file could not be read.");
  const threads = Array.from({ length: colors }, (_, i) => {
    const index = Math.abs(view.getInt32(116 + i * 4, true)), t = JEF_THREADS[(index - 1 + JEF_THREADS.length) % JEF_THREADS.length];
    return { rgb: hexRgb(t[0]), name: t[1], code: t[2] };
  });
  const stitches: EmbroideryStitch[] = [], s8 = (b: number) => (b > 127 ? b - 256 : b);
  let x = 0, y = 0, color = 0;
  for (let i = offset; i + 1 < bytes.length; i += 2) {
    if (bytes[i] !== 0x80) { x += s8(bytes[i]); y -= s8(bytes[i + 1]); stitches.push({ x, y, color, jump: false }); continue; }
    const command = bytes[i + 1];
    if (command === 0x10 || i + 3 >= bytes.length) break;
    i += 2;
    if (command === 0x01) color = Math.min(colors - 1, color + 1);
    else if (command === 0x02) { x += s8(bytes[i]); y -= s8(bytes[i + 1]); stitches.push({ x, y, color, jump: true }); }
    else break;
  }
  const sewn = stitches.filter(s => !s.jump);
  if (!sewn.length) throw new Error("This .jef file has no stitches.");
  const xs = sewn.map(s => s.x), ys = sewn.map(s => s.y), left = Math.min(...xs), top = Math.min(...ys);
  return { threads, stitches, bounds: { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }, stitchCount: sewn.length };
}

// Where the design sits on a canvas: scale (px per 0.1 mm) and offset, fitted inside the box with no stretching.
export function fitDesign(d: EmbroideryDesign, box: { x: number; y: number; width: number; height: number }) {
  const scale = Math.min(box.width / Math.max(1, d.bounds.width), box.height / Math.max(1, d.bounds.height));
  return { scale, x: box.x + (box.width - d.bounds.width * scale) / 2 - d.bounds.left * scale, y: box.y + (box.height - d.bounds.height * scale) / 2 - d.bounds.top * scale };
}
// Thread colours by sheen level, so the hot loop never builds colour strings.
const tones = new Map<string, string[]>();
function tone(rgb: number[], level: number) {
  const key = rgb.join(","), cached = tones.get(key) ?? Array.from({ length: 3 * 16 }, (_, i) => {
    const part = Math.floor(i / 16), sheen = 0.78 + 0.4 * (i % 16) / 15;
    // part 0: the thread's dark edge, 1: its body, 2: the bright crest of the twist.
    const lift = part === 0 ? -0.3 : part === 1 ? 0 : 0.24, base = rgb.map(v => Math.min(255, v * sheen + (sheen > 1 ? (sheen - 1) * 60 : 0)));
    return `rgb(${base.map(v => Math.round(lift > 0 ? v + (255 - v) * lift : v * (1 + lift))).join(",")})`;
  });
  tones.set(key, cached);
  return (part: number) => cached[part * 16 + level];
}
// Sews stitches [from, to) onto ctx one by one, in machine order, so each stitch lies over the ones before it like
// real thread: a dark rounded edge (the needle holes read as darker ends), the thread body, and a short bright crest
// along its middle. Stitches catch the light by direction (light from the top left), so areas sewn at different
// angles show different sheen, as in a real stitch-out. Jumps are never drawn.
export function drawStitches(ctx: CanvasRenderingContext2D, d: EmbroideryDesign, fit: ReturnType<typeof fitDesign>, from: number, to: number) {
  // Sewn thread flattens to about 0.55 mm, so rows of fill (usually 0.4–0.5 mm apart) close up with no fabric between.
  const w = Math.max(1, 5.5 * fit.scale), k = fit.scale, ox = fit.x, oy = fit.y;
  ctx.save(); ctx.lineCap = "round";
  for (let i = Math.max(1, from); i < to; i++) {
    const s = d.stitches[i], p = d.stitches[i - 1];
    if (s.jump) continue;
    const x0 = ox + p.x * k, y0 = oy + p.y * k, x1 = ox + s.x * k, y1 = oy + s.y * k, dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    // Sheen: brightest for stitches running across the light (top-left to bottom-right diagonal is darkest).
    // Plus a small fixed jitter per stitch: real thread never lies perfectly even, and it breaks up regular stripes.
    const hash = Math.imul(i, 2654435761) >>> 0, jitter = (hash >>> 28) - 8, level = Math.max(0, Math.min(15, (len ? Math.round(13 * Math.abs(dx - dy) / (len * Math.SQRT2)) : 7) + (jitter >> 2)));
    const t = tone(d.threads[s.color].rgb, level);
    ctx.strokeStyle = t(0); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = t(1); ctx.lineWidth = w * 0.72; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    if (len > w * 1.2) {
      // The crest sits toward the light and stops short of the needle holes.
      const nx = -dy / len, ny = dx / len, side = nx + ny > 0 ? -1 : 1, cx = nx * side * w * 0.12, cy = ny * side * w * 0.12;
      ctx.strokeStyle = t(2); ctx.lineWidth = Math.max(1, w * 0.36); ctx.beginPath();
      // Each crest starts and stops a little differently, so neighbouring rows of fill never line up into stripes.
      const a = 0.14 + (jitter & 7) * 0.025, b = 0.86 - ((jitter >> 1) & 7) * 0.025;
      ctx.moveTo(x0 + dx * a + cx, y0 + dy * a + cy); ctx.lineTo(x0 + dx * b + cx, y0 + dy * b + cy); ctx.stroke();
    }
  }
  ctx.restore();
}
// Linen-white backdrop with a faint weave grid, like the stitch-out videos sellers post.
export function drawBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.fillStyle = "#f2f0ea"; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "rgba(0,0,0,0.025)";
  for (let y = 0; y < height; y += 4) ctx.fillRect(0, y, width, 1);
  for (let x = 0; x < width; x += 4) ctx.fillRect(x, 0, 1, height);
}
// The machine's needle cursor: a small white crosshair with a dark outline, as in embroidery software stitch-outs.
export function drawNeedle(ctx: CanvasRenderingContext2D, x: number, y: number, size = 16) {
  ctx.save(); ctx.lineCap = "square";
  for (const [colour, width] of [["#3a3a3a", 5], ["#ffffff", 2]] as const) {
    ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.beginPath();
    ctx.moveTo(x - size, y); ctx.lineTo(x + size, y); ctx.moveTo(x, y - size); ctx.lineTo(x, y + size); ctx.stroke();
  }
  ctx.restore();
}
export const EMBROIDERY_SEW_MS = 9000, EMBROIDERY_HOLD_MS = 2500;
// How many stitches are sewn at `ms` of the video: an even pace by stitch, then the finished design holds.
export const stitchesAt = (d: EmbroideryDesign, ms: number) => Math.min(d.stitches.length, Math.round(d.stitches.length * Math.min(1, ms / EMBROIDERY_SEW_MS)));
export const designSize = (d: EmbroideryDesign) => ({ widthMm: d.bounds.width / 10, heightMm: d.bounds.height / 10, widthIn: d.bounds.width / 254, heightIn: d.bounds.height / 254 });

const canvasOf = (width: number, height: number) => { const c = document.createElement("canvas"); c.width = width; c.height = height; return c; };
// Stitches are sewn at 2× and scaled down: thread detail finer than a pixel then reads as soft sheen, like a photo,
// instead of hard stripes.
const SS = 2;
function sewInto(ctx: CanvasRenderingContext2D, d: EmbroideryDesign, box: { x: number; y: number; width: number; height: number }) {
  const pad = 16, big = canvasOf(Math.ceil(box.width * SS) + 2 * pad, Math.ceil(box.height * SS) + 2 * pad);
  drawStitches(big.getContext("2d")!, d, fitDesign(d, { x: pad, y: pad, width: big.width - 2 * pad, height: big.height - 2 * pad }), 0, d.stitches.length);
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(big, box.x - pad / SS, box.y - pad / SS, big.width / SS, big.height / SS);
  ctx.restore();
}
// Square listing image: the whole design sewn on the linen backdrop, filling 80% of the frame.
export function embroideryImage(d: EmbroideryDesign, size = 2000) {
  const c = canvasOf(size, size), ctx = c.getContext("2d")!;
  drawBackdrop(ctx, size, size);
  sewInto(ctx, d, { x: size * 0.1, y: size * 0.1, width: size * 0.8, height: size * 0.8 });
  return c;
}
// The sewn design alone on transparency (long edge `size`), for the embroidery mockup templates.
export function embroideryCutout(d: EmbroideryDesign, size = 2000) {
  // Room for the thread itself (about 0.4 mm wide plus its shadow) beyond the outermost needle points.
  const scale = size / (Math.max(d.bounds.width, d.bounds.height) + 16), pad = Math.ceil(8 * scale);
  const c = canvasOf(Math.ceil(d.bounds.width * scale) + 2 * pad, Math.ceil(d.bounds.height * scale) + 2 * pad);
  sewInto(c.getContext("2d")!, d, { x: pad, y: pad, width: c.width - 2 * pad, height: c.height - 2 * pad });
  return c;
}
// Square "details" image for a listing: the design, its finished size, stitch count and every thread with its swatch.
export function embroideryDetails(d: EmbroideryDesign, title: string, size = 2000) {
  const c = canvasOf(size, size), ctx = c.getContext("2d")!, u = size / 1000, s = designSize(d), shop = brand().name, look = themeFor(shop);
  if (look.id === "fable") {
    const rows = d.threads.map((t, i): [string, string, string] => [`${i + 1}. ${t.code}`, t.name, `rgb(${t.rgb.join(",")})`]), half = rows.length > 6 ? Math.ceil(rows.length / 2) : rows.length;
    createGrid(ctx, size, look, shop).facts([`${s.widthIn.toFixed(2)} x ${s.heightIn.toFixed(2)} in`, `${s.widthMm.toFixed(0)} x ${s.heightMm.toFixed(0)} mm`, `${d.stitchCount.toLocaleString("en-US")} stitches`, `${d.threads.length} Janome thread color${d.threads.length === 1 ? "" : "s"}`],
      (g, b) => { g.fillStyle = GRID_WALL; g.fillRect(b.x, b.y, b.w, b.h); sewInto(g, d, { x: b.x + 50, y: b.y + 50, width: b.w - 100, height: b.h - 100 }); }, [rows.slice(0, half), rows.slice(half)].filter(r => r.length), title);
    return c;
  }
  drawBackdrop(ctx, size, size);
  sewInto(ctx, d, { x: 80 * u, y: 70 * u, width: 840 * u, height: 470 * u });
  ctx.fillStyle = "#ffffffd9"; ctx.beginPath(); ctx.roundRect(60 * u, 580 * u, 880 * u, 360 * u, 24 * u); ctx.fill();
  ctx.fillStyle = "#2d2a26"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.font = `700 ${36 * u}px Manrope, sans-serif`; ctx.fillText(title.slice(0, 40), 100 * u, 640 * u);
  ctx.font = `400 ${24 * u}px Manrope, sans-serif`; ctx.fillStyle = "#5c5750";
  ctx.fillText(`${s.widthMm.toFixed(0)} × ${s.heightMm.toFixed(0)} mm  ·  ${s.widthIn.toFixed(2)} × ${s.heightIn.toFixed(2)} in  ·  ${d.stitchCount.toLocaleString("en-US")} stitches  ·  ${d.threads.length} colour${d.threads.length === 1 ? "" : "s"}`, 100 * u, 684 * u);
  const columns = d.threads.length > 6 ? 2 : 1, rows = Math.ceil(d.threads.length / columns), row = Math.min(48, 220 / Math.max(1, rows)) * u;
  d.threads.forEach((t, i) => {
    const x = (100 + (i >= rows ? 420 : 0)) * u, y = 720 * u + (i % rows) * row;
    ctx.fillStyle = `rgb(${t.rgb.join(",")})`; ctx.beginPath(); ctx.arc(x + row * 0.35, y + row * 0.45, row * 0.32, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#0000002a"; ctx.lineWidth = u; ctx.stroke();
    ctx.fillStyle = "#2d2a26"; ctx.font = `400 ${Math.min(24 * u, row * 0.55)}px Manrope, sans-serif`;
    ctx.fillText(`${i + 1}. Janome ${t.code} ${t.name}`, x + row * 0.9, y + row * 0.62);
  });
  return c;
}
// The stitch-out video: the design sews itself in machine order with the needle cursor, then holds. `frame(ms)` draws the frame for that
// time; only the stitches added since the previous call are sewn, so every frame is cheap. Square or 9:16.
export function embroideryVideo(d: EmbroideryDesign, vertical = false) {
  const width = 1080, height = vertical ? 1920 : 1080, canvas = canvasOf(width, height), ctx = canvas.getContext("2d")!;
  const backdrop = canvasOf(width, height), sewn = canvasOf(width * SS, height * SS), sewnCtx = sewn.getContext("2d")!;
  drawBackdrop(backdrop.getContext("2d")!, width, height);
  // 9:16 keeps the design clear of the apps' top and bottom zones.
  const box = vertical ? { x: 90, y: 420, width: 900, height: 1080 } : { x: 110, y: 110, width: 860, height: 860 }, fit = fitDesign(d, box);
  const fitBig = fitDesign(d, { x: box.x * SS, y: box.y * SS, width: box.width * SS, height: box.height * SS });
  let done = 0;
  return {
    canvas, width, height, durationMs: EMBROIDERY_SEW_MS + EMBROIDERY_HOLD_MS,
    frame(ms: number) {
      const upTo = stitchesAt(d, ms);
      if (upTo < done) { sewnCtx.clearRect(0, 0, sewn.width, sewn.height); done = 0; }
      if (upTo > done) { drawStitches(sewnCtx, d, fitBig, done, upTo); done = upTo; }
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.drawImage(backdrop, 0, 0); ctx.drawImage(sewn, 0, 0, width, height);
      // The needle shows while sewing and leaves once the design is finished.
      const needle = d.stitches[Math.max(0, upTo - 1)];
      if (upTo > 0 && upTo < d.stitches.length) drawNeedle(ctx, fit.x + needle.x * fit.scale, fit.y + needle.y * fit.scale);
    },
  };
}
