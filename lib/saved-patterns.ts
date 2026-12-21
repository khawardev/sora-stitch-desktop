import "server-only";
import { randomUUID } from "node:crypto";
import { readdir, rm } from "node:fs/promises";
import { dataPath, readJson, writeJson } from "@/lib/local-data";
import { validatePattern } from "@/lib/pattern";
import type { Actor } from "@/lib/request-context";

// Desktop app: saved charts are JSON files in <data folder>/patterns, one per pattern. `data` is the editor's
// Pattern JSON (validated before saving); width/height/colours are copied out for the list view.
type Row = { id: string; title: string; width: number; height: number; colours: number; data: unknown; createdAt: string; updatedAt: string };
const ID = /^[0-9a-f-]{36}$/;
const file = (id: string) => dataPath("patterns", `${id}.json`);
const read = (id: string) => (ID.test(id) ? readJson<Row | null>(file(id), null) : Promise.resolve(null));
const summary = (r: Row) => ({ id: r.id, title: r.title, width: r.width, height: r.height, colours: r.colours, updatedAt: new Date(r.updatedAt) });

export async function listPatterns(_user: Actor) {
  const names = await readdir(dataPath("patterns")).catch(() => [] as string[]);
  const rows = await Promise.all(names.filter(n => n.endsWith(".json")).map(n => read(n.slice(0, -5))));
  return rows.filter((r): r is Row => Boolean(r)).map(summary).sort((a, b) => +b.updatedAt - +a.updatedAt);
}

export async function getPattern(_user: Actor, id: string) {
  const row = await read(id);
  return row ? { ...row, createdAt: new Date(row.createdAt), updatedAt: new Date(row.updatedAt) } : null;
}

// Creates a pattern, or updates it when `id` exists. Returns null for an id that doesn't.
export async function savePattern(_user: Actor, input: unknown, id?: string) {
  const pattern = validatePattern(input), now = new Date().toISOString();
  const fields = { title: pattern.title.trim() || "Untitled pattern", width: pattern.width, height: pattern.height, colours: pattern.palette.length, data: pattern };
  const old = id ? await read(id) : null;
  if (id && !old) return null;
  const row: Row = { id: old?.id ?? randomUUID(), createdAt: old?.createdAt ?? now, ...fields, updatedAt: now };
  await writeJson(file(row.id), row);
  return summary(row);
}

export async function deletePattern(_user: Actor, id: string) {
  if (!(await read(id))) return false;
  await rm(file(id), { force: true });
  return true;
}
