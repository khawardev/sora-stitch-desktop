import { z } from "zod";
import type { Rect, Clip, Floating } from "./selection";
import { validatePattern } from "./pattern";
import { TRIMS, type BookInfo, type Trim } from "./kdp";
import type { ConversionSettings, DisplayKind, Pattern, Thread } from "./types";

// display: the frame, hoop or Q-Snap (inches) the patterns are sized to fit; replaces width when set.
export type KdpSettings = { width: number; colors: number; display?: { kind: DisplayKind; width: number; height: number } };
export type KdpUpload = { src: string; dpi: number } | null;
export type KdpEditorDraft = {
  pattern: Pattern; source: string; settings: ConversionSettings;
  past: Pattern[]; future: Pattern[];
  unedited?: boolean; originBase?: Pattern | null; threadSwaps?: [string, Thread][];
  background?: "white" | "grey" | "black";
  sizeInches?: { width: string; height: string };
  selection?: Rect | null; floating?: Floating | null; clipboard?: { clip: Clip; source: Rect } | null;
  expanded?: boolean; draftWidth?: string | null; draftColors?: string | null;
  tool: "pan" | "paint" | "erase" | "pick" | "select" | "text";
  activeColor: number; brush: number; mode: "stitches" | "symbols" | "blocks"; grid: boolean;
};
export type KdpDesign = { id: string; src: string; title: string; settings: KdpSettings; status: "queued" | "working" | "done" | "error"; pattern?: Pattern; error?: string; edited?: boolean; editorSettings?: ConversionSettings; draft?: KdpEditorDraft; link?: string };
// `titleFill`: optional picture painted inside the big title word; `titleFillOpacity` 0–1.
export type KdpCoverDesign = { art: KdpUpload; line: string; text: string; lines: string; titleFill?: KdpUpload; titleFillOpacity?: number; bigNumber?: boolean };
export type KdpProject = {
  format: "sorastitch-kdp"; version: 1;
  info: BookInfo; defaults: KdpSettings; coverMode: "auto" | "upload" | "design";
  colour: string; accent: string; badge: string; seed: number;
  front: KdpUpload; back: KdpUpload; guides: boolean; designs: KdpDesign[];
  // Optional front cover shown in the Amazon A+ images instead of the print cover.
  showcase?: KdpUpload;
  // "design" cover mode: the seller's art with the book's text, border and separator drawn over it (lib/book-cover).
  coverDesign?: KdpCoverDesign;
  editing: string | null; view: "interior" | "cover"; spread: number;
  // Book-wide thread swaps (from DMC code → thread), re-applied to every pattern after it's rebuilt.
  swaps?: [string, Thread][];
};
const image = z.string().regex(/^data:image\/(png|jpe?g|webp|avif|gif|bmp|svg\+xml)[;,]/i, "The backup must include the original image data.");
const integer = z.number().int().nonnegative();
const settings = z.object({ width: z.number().int().min(1).max(1240), colors: z.number().int().min(1).max(150), display: z.object({ kind: z.enum(["frame", "hoop", "qsnap"]), width: z.number().min(2).max(60), height: z.number().min(2).max(60) }).optional() });
// Keep every conversion option, including options introduced in later editor revisions.
const conversion = settings.extend({ crop: z.boolean(), removeBackground: z.boolean(), coverage: z.number().min(0).max(1) }).passthrough();
const pattern = z.unknown().transform((value, ctx) => {
  try { return validatePattern(value); } catch (error) { ctx.addIssue({ code: "custom", message: error instanceof Error ? error.message : "Invalid pattern" }); return z.NEVER; }
});
const upload = z.object({ src: image, dpi: z.number().finite().nonnegative() }).nullable();
const thread = z.object({ code: z.string(), name: z.string(), hex: z.string().regex(/^#[\da-f]{6}$/i), rgb: z.array(z.number().min(0).max(255)).length(3), half: z.boolean().optional(), blend: z.tuple([z.string(), z.string()]).optional() });
const rect = z.object({ x: z.number().int(), y: z.number().int(), w: integer.positive(), h: integer.positive() });
const clip = z.object({ w: integer.positive(), h: integer.positive(), cells: z.array(z.number().int().min(-1)) }).refine(c => c.cells.length === c.w * c.h, "Invalid copied stitches");
const draft = z.object({
  selection: rect.nullable().optional(), floating: z.object({ clip, left: z.number().int(), top: z.number().int(), overlay: z.boolean().optional() }).nullable().optional(), clipboard: z.object({ clip, source: rect }).nullable().optional(),
  unedited: z.boolean().optional(), originBase: pattern.nullable().optional(), threadSwaps: z.array(z.tuple([z.string(), thread])).optional(),
  background: z.enum(["white", "grey", "black"]).optional(), sizeInches: z.object({ width: z.string(), height: z.string() }).optional(), expanded: z.boolean().optional(), draftWidth: z.string().nullable().optional(), draftColors: z.string().nullable().optional(),
  pattern, source: image, settings: conversion, past: z.array(pattern).max(40), future: z.array(pattern).max(40), tool: z.enum(["pan", "paint", "erase", "pick", "select", "text"]), activeColor: integer, brush: z.number().int().positive(), mode: z.enum(["stitches", "symbols", "blocks"]), grid: z.boolean() });
const schema = z.object({
  format: z.literal("sorastitch-kdp"), version: z.literal(1),
  info: z.object({ title: z.string().max(90), subtitle: z.string().max(120), author: z.string().max(60), trim: z.enum(Object.keys(TRIMS) as [Trim, ...Trim[]]), paper: z.enum(["premium-color", "standard-color", "bw-white", "bw-cream"]), isbn: z.string().max(20).optional(), links: z.string().max(600).optional() }),
  defaults: settings, coverMode: z.enum(["auto", "upload", "design"]), colour: z.string().regex(/^#[\da-f]{6}$/i), accent: z.string().regex(/^#[\da-f]{6}$/i), badge: z.string().max(10), seed: integer,
  front: upload, back: upload, guides: z.boolean(),
  showcase: upload.optional(),
  coverDesign: z.object({ art: upload, line: z.string().max(100), text: z.string().regex(/^#[\da-f]{6}$/i), lines: z.string().regex(/^#[\da-f]{6}$/i), titleFill: upload.optional(), titleFillOpacity: z.number().min(0).max(1).optional(), bigNumber: z.boolean().optional() }).optional(),
  designs: z.array(z.object({ id: z.string().min(1), src: image, title: z.string().max(120), settings, status: z.enum(["queued", "working", "done", "error"]), pattern: pattern.optional(), error: z.string().optional(), edited: z.boolean().optional(), editorSettings: conversion.optional(), draft: draft.optional(), link: z.string().max(500).optional() })),
  editing: z.string().nullable(), view: z.enum(["interior", "cover"]), spread: integer,
  swaps: z.array(z.tuple([z.string(), thread])).optional(),
});
export function parseKdpProject(value: unknown): KdpProject {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error(`Invalid KDP backup: ${result.error.issues[0]?.message ?? "unsupported file"}`);
  const project = result.data as KdpProject;
  const ids = new Set(project.designs.map(d => d.id));
  if (ids.size !== project.designs.length || (project.editing !== null && !project.designs.some(d => d.id === project.editing && d.pattern)) || project.designs.some(d => d.status === "done" && !d.pattern)) throw new Error("Invalid KDP backup: inconsistent designs.");
  return project;
}
export function serializeKdpProject(project: KdpProject): string { return JSON.stringify(project); }

async function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("Browser storage is unavailable. Export a complete backup to keep your book.")); return; }
    const request = indexedDB.open("sorastitch-kdp", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("projects");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Close other KDP tabs to enable browser saving."));
  });
}
export async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("projects", mode);
    const request = run(tx.objectStore("projects"));
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Browser saving failed. Export a complete backup before leaving.")); };
    tx.onerror = () => { /* onabort reports the transaction failure */ };
  });
}
export async function loadKdpProject(): Promise<KdpProject | null> {
  const value = await transaction<unknown>("readonly", store => store.get("current"));
  return value === undefined ? null : parseKdpProject(value);
}
export async function saveKdpProject(project: KdpProject): Promise<void> {
  await transaction("readwrite", store => store.put(project, "current"));
}
