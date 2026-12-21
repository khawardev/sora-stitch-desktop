import "server-only";
import { randomUUID } from "node:crypto";
import { requireActor } from "./request-context";
import { APP, del, listAll as blobs, put } from "./storage";
import sharp from "sharp";
import { AUTO_RATIOS, detectTemplate } from "./template-detect";
import { autoCrops, chooseTemplates, cropProblems, kindOf, validateTemplate, type Box, type MockupTemplate, type Overlay, type TemplateKind } from "./template-mockup";

// Mockup templates live in Cloudflare R2 (lib/storage) under the permanent "app/" prefix, which the daily cleanup never touches,
// in one folder per user (app/templates/<userId>/): each user sees and changes only their own. The user comes from the
// request context (guarded() or /api/mcp). Each save writes a new metadata file (random suffix, so the CDN never serves
// an old version) and deletes the older ones.
const prefix = () => `${APP}templates/${requireActor().id}/`;
const metaPrefix = (id: string) => `${prefix()}${id}/meta`;
const ID = /^[a-z0-9-]{1,80}$/;

const newest = <T extends { uploadedAt: Date }>(list: T[]) => [...list].sort((a, b) => +new Date(b.uploadedAt) - +new Date(a.uploadedAt));
const readMeta = async (url: string) => (await (await fetch(url, { cache: "no-store" })).json()) as MockupTemplate;

async function writeMeta(t: MockupTemplate) {
  const old = await blobs(metaPrefix(t.id));
  await put(`${metaPrefix(t.id)}.json`, JSON.stringify(t, null, 2), { contentType: "application/json" });
  if (old.length) await del(old.map(b => b.url));
  return t;
}

// `kind` limits the list to one catalog (cross-stitch or embroidery); without it every template is listed.
export async function listTemplates(search = "", kind?: TemplateKind) {
  const root = prefix();
  const metas = (await blobs(root)).filter(b => /\/meta[^/]*\.json$/.test(b.pathname));
  const latest = new Map<string, string>();
  for (const b of newest(metas)) { const id = b.pathname.slice(root.length).split("/")[0]; if (!latest.has(id)) latest.set(id, b.url); }
  const q = search.trim().toLowerCase();
  return (await Promise.all([...latest.values()].map(readMeta))).filter(t => (!kind || kindOf(t) === kind) && (!q || t.name.toLowerCase().includes(q) || t.id.includes(q))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getTemplate(id: string) {
  const [meta] = ID.test(id) ? newest(await blobs(metaPrefix(id))) : [];
  if (meta) return readMeta(meta.url);
  const ids = (await listTemplates()).map(t => t.id);
  throw new Error(`No template "${id}". Available templates: ${ids.length ? ids.join(", ") : "none yet (create one with upload_template)"}.`);
}

// The stored background: upright JPEG, at most 3000px.
const normalise = (image: Buffer) => sharp(image, { limitInputPixels: 60_000_000 }).rotate().resize({ width: 3000, height: 3000, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 92 }).toBuffer({ resolveWithObject: true })
  .catch(() => { throw new Error("The background could not be opened. Try a PNG, JPG, WebP or AVIF file."); });

// Suggested overlay, subject and crops for a background, without saving anything.
export async function detectAreas(image: Buffer, options: { ratios?: string[]; vision?: boolean; kind?: TemplateKind } = {}) {
  const { data } = await normalise(image);
  return { ...(await detectTemplate(data, options)), image: data };
}

// Stores the background and the validated boxes beside it. Overlay, subjectBox and crops left out are detected from
// the image (auto setup); `ratios` lists the crops to set up automatically beside any given ones.
export async function createTemplate(a: { name: string; kind?: TemplateKind; image: Buffer; overlay?: Overlay; subjectBox?: Box; crops?: Record<string, Box>; ratios?: string[]; safeTop?: number; safeBottom?: number; padding?: number }) {
  const name = a.name.trim().slice(0, 120);
  if (!name) throw new Error("Give the template a name.");
  const { data, info } = await normalise(a.image);
  const safeTop = a.safeTop ?? 0.12, safeBottom = a.safeBottom ?? 0.12;
  const auto = !a.overlay || !a.subjectBox ? await detectTemplate(data, { ratios: a.ratios ?? AUTO_RATIOS, safeTop, safeBottom, kind: a.kind }) : undefined;
  const subjectBox = a.subjectBox ?? auto!.subjectBox, overlay = a.overlay ?? auto!.overlay;
  // Crops: the given ones win; requested (or, with none given, the usual) ratios are filled in automatically.
  const wanted = (a.ratios ?? (a.crops ? [] : AUTO_RATIOS)).filter(r => !a.crops?.[r]);
  const filled = autoCrops({ backgroundWidth: info.width, backgroundHeight: info.height, subjectBox, safeTop, safeBottom }, wanted);
  const fields = { backgroundWidth: info.width, backgroundHeight: info.height, overlay: { ...overlay, rotation: overlay.rotation ?? 0 }, subjectBox, crops: { ...filled.crops, ...a.crops } };
  validateTemplate(fields);
  const id = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "template"}-${randomUUID().slice(0, 6)}`;
  const background = await put(`${prefix()}${id}/background.jpg`, data, { contentType: "image/jpeg" });
  const template = await writeMeta({ id, kind: a.kind ?? "cross-stitch", name, backgroundImage: background.url, ...fields, safeTop, safeBottom, padding: a.padding ?? 0.06, createdAt: new Date().toISOString() });
  return { template, skipped: filled.skipped, detected: auto ? { method: auto.method, notes: auto.notes } : undefined };
}

// Any settings of a saved template. Crops given replace those ratios (others stay); `autoCrops` re-frames the listed
// ratios automatically around the (new) subject. `redetect` runs the auto setup again on the saved background (design
// area, subject and every stored ratio's crop); values given alongside still win. Everything is checked before saving.
export async function updateTemplate(id: string, a: { name?: string; overlay?: Overlay; subjectBox?: Box; crops?: Record<string, Box>; autoCrops?: string[]; removeCrops?: string[]; safeTop?: number; safeBottom?: number; padding?: number; redetect?: boolean }) {
  const saved = await getTemplate(id);
  const auto = a.redetect ? await detectTemplate(Buffer.from(await (await fetch(saved.backgroundImage)).arrayBuffer()), { ratios: [...new Set([...AUTO_RATIOS, ...Object.keys(saved.crops), ...(a.autoCrops ?? [])])], kind: kindOf(saved), safeTop: a.safeTop ?? saved.safeTop, safeBottom: a.safeBottom ?? saved.safeBottom }) : undefined;
  const t: MockupTemplate = auto ? { ...saved, overlay: auto.overlay, subjectBox: auto.subjectBox, crops: auto.crops } : saved;
  const next: MockupTemplate = { ...t, ...(a.name?.trim() ? { name: a.name.trim().slice(0, 120) } : {}), overlay: a.overlay ?? t.overlay, subjectBox: a.subjectBox ?? t.subjectBox, safeTop: a.safeTop ?? t.safeTop, safeBottom: a.safeBottom ?? t.safeBottom, padding: a.padding ?? t.padding };
  // Stored crops the new subject no longer fits in are re-framed around it; ones it cannot fit at all are dropped (reported).
  const stale = Object.keys(t.crops).filter(r => !a.crops?.[r] && cropProblems(next, r, t.crops[r]).length);
  const filled = autoCrops(next, [...new Set([...(a.autoCrops ?? []), ...stale])]);
  next.crops = Object.fromEntries(Object.entries({ ...t.crops, ...filled.crops, ...a.crops }).filter(([r]) => r === "1:1" || (!a.removeCrops?.includes(r) && !(stale.includes(r) && filled.skipped[r]))));
  validateTemplate(next);
  return { template: await writeMeta(next), skipped: { ...auto?.skipped, ...filled.skipped }, detected: auto ? { method: auto.method, notes: auto.notes } : undefined };
}

// Replaces the given ratios' crops (others stay), after an optional new subjectBox; every crop is checked again.
export async function updateTemplateCrops(id: string, crops: Record<string, Box>, subjectBox?: Box) {
  return (await updateTemplate(id, { crops, subjectBox })).template;
}

// Random templates of one kind for `count` designs, none repeated within the last 10 picks while another is free. The
// recent picks are remembered in R2 (one history per kind), so the app and MCP share them across calls.
export async function pickTemplates(count: number, templateIds?: string[], kind: TemplateKind = "cross-stitch") {
  // "recent" and "embroidery-recent": neither name is a prefix of the other, so each list() finds only its own file.
  const RECENT = `${prefix()}_state/${kind === "embroidery" ? "embroidery-" : ""}recent`;
  const all = await listTemplates("", kind), pool = templateIds?.length ? templateIds.map(id => all.find(t => t.id === id) ?? (() => { throw new Error(`No template "${id}". Available templates: ${all.map(t => t.id).join(", ") || "none"}.`); })()) : all;
  if (!pool.length) throw new Error(`No ${kind} templates yet. Create one with upload_template (kind: "${kind}").`);
  const [latest] = newest(await blobs(RECENT));
  const recent: string[] = latest ? await fetch(latest.url, { cache: "no-store" }).then(r => r.json()).catch(() => []) : [];
  const { picks } = chooseTemplates(pool.map(t => t.id), recent, count);
  // The shared history keeps templates outside this pool too.
  let history = recent;
  for (const id of picks) history = [...history.filter(h => h !== id), id];
  const old = await blobs(RECENT);
  await put(`${RECENT}.json`, JSON.stringify(history.slice(-10)), { contentType: "application/json" });
  if (old.length) await del(old.map(b => b.url));
  return picks.map(id => pool.find(t => t.id === id)!);
}

export async function deleteTemplate(id: string) {
  await getTemplate(id);
  // Everything under the template's own folder (metadata and background) belongs to it alone.
  const files = await blobs(`${prefix()}${id}/`);
  if (files.length) await del(files.map(b => b.url));
  return { deleted: true, templateId: id };
}
