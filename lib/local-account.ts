import { dataPath, readJson, writeJson } from "./local-data";

// Desktop app: one person, no sign-in. Their profile, shop branding and AI keys sit in <data folder>/settings.json.
export type Settings = { name?: string; shopName?: string; shopUrl?: string; shops?: string; openaiKey?: string; geminiKey?: string; githubToken?: string };
const FILE = () => dataPath("settings.json");
export const readSettings = () => readJson<Settings>(FILE(), {});

export async function saveSettings(patch: Settings) {
  const next = { ...(await readSettings()), ...patch };
  await writeJson(FILE(), next);
  applyKeys(next);
  return next;
}

// Keys saved in Settings win over .env.local; the AI code reads process.env on every call.
export function applyKeys(s: Settings) {
  if (s.openaiKey) process.env.OPENAI_API_KEY = s.openaiKey;
  if (s.geminiKey) process.env.GEMINI_API_KEY = s.geminiKey;
}
let loaded: Promise<void> | undefined;
export const loadKeys = () => (loaded ??= readSettings().then(applyKeys));

// The shape the pages used from the signed-in user.
export async function localUser() {
  const s = await readSettings();
  return { id: "local", name: s.name || "You", email: "", role: "admin", plan: "pro", shopName: s.shopName || null, shopUrl: s.shopUrl || null, shops: s.shops || null };
}
