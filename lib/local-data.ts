import path from "node:path";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";

// Desktop app: everything it keeps lives in one folder on this computer. Electron passes its user-data folder
// (electron/main.js); `next dev` and the MCP server use .local-data in the repo.
export const DATA_DIR = path.resolve(process.env.SORA_DATA_DIR || path.join(process.cwd(), ".local-data"));
export const dataPath = (...parts: string[]) => path.join(DATA_DIR, ...parts);

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  try { return JSON.parse(await readFile(file, "utf8")) as T; } catch { return fallback; }
}
// Write to a temp file and rename, so a crash mid-write never leaves half a file.
export async function writeJson(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(value));
  await rename(`${file}.tmp`, file);
}
