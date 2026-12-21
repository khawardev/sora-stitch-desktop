// Tapestry autosave: one browser entry per pattern ("draft"), so several tabs, each on its own pattern, never overwrite
// each other. Each tab remembers its draft in sessionStorage (survives a reload of that tab); every draft can be
// reopened from the Recent drafts list. Oldest drafts beyond MAX_DRAFTS are dropped.
import { parseTapestry, type TapestryPattern } from "./tapestry";

const PREFIX = "sorastitch-tapestry-draft:", TAB_KEY = "sorastitch-tapestry-tab", LEGACY_KEY = "sorastitch-tapestry", BUNDLE_KEY = "sorastitch-tapestry-bundle";
export const MAX_DRAFTS = 20;
export type DraftInfo = { id: string; title: string; width: number; height: number; savedAt: number };
type Stored = { savedAt: number; pattern: TapestryPattern };

export const newDraftId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const read = (store: Storage, id: string): Stored | null => { try { const v = JSON.parse(store.getItem(PREFIX + id) || "null"); return v?.pattern ? v : null; } catch { return null; } };

export function listDrafts(store: Storage = localStorage): DraftInfo[] {
  const out: DraftInfo[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i); if (!key?.startsWith(PREFIX)) continue;
    const id = key.slice(PREFIX.length), v = read(store, id);
    if (v) out.push({ id, title: String(v.pattern.title || "Untitled"), width: v.pattern.width, height: v.pattern.height, savedAt: v.savedAt });
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}
export function loadDraft(id: string, store: Storage = localStorage): TapestryPattern | null {
  const v = read(store, id); if (!v) return null;
  try { return parseTapestry(v.pattern); } catch { return null; }
}
// Saves this draft; when storage is full, drops the oldest other drafts and tries again. Throws if it still won't fit.
// Drafts in the bundle are never dropped.
export function saveDraft(id: string, p: TapestryPattern, store: Storage = localStorage) {
  const value = JSON.stringify({ savedAt: Date.now(), pattern: p } satisfies Stored), keep = new Set(bundleIds(store));
  const others = () => listDrafts(store).filter(d => d.id !== id && !keep.has(d.id));
  const old = others();
  for (const d of old.slice(Math.max(0, MAX_DRAFTS - 1 - keep.size))) store.removeItem(PREFIX + d.id);
  for (let tries = old.length; ; tries--) {
    try { store.setItem(PREFIX + id, value); return; }
    catch (e) { const oldest = others().pop(); if (!oldest || tries <= 0) throw e; store.removeItem(PREFIX + oldest.id); }
  }
}
// The bundle: draft ids in listing order (several patterns sold as one listing).
export function bundleIds(store: Storage = localStorage): string[] {
  try { const v = JSON.parse(store.getItem(BUNDLE_KEY) || "[]"); return Array.isArray(v) ? v.filter(x => typeof x === "string") : []; } catch { return []; }
}
export const setBundleIds = (ids: string[], store: Storage = localStorage) => store.setItem(BUNDLE_KEY, JSON.stringify(ids));
// This tab's draft id (kept across reloads of the tab).
export const tabDraft = () => { try { return sessionStorage.getItem(TAB_KEY); } catch { return null; } };
export const setTabDraft = (id: string) => { try { sessionStorage.setItem(TAB_KEY, id); } catch { /* private mode: the draft list still works */ } };
// A duplicated browser tab inherits its draft id, so two tabs would overwrite one draft. Tabs answer on this channel
// which draft they have open; a tab asks before reopening or opening a draft.
const CHANNEL = "sorastitch-tapestry-drafts";
export function draftInUse(id: string, ms = 250): Promise<boolean> {
  if (typeof BroadcastChannel === "undefined") return Promise.resolve(false);
  return new Promise(done => {
    const ch = new BroadcastChannel(CHANNEL), timer = setTimeout(() => { ch.close(); done(false); }, ms);
    ch.onmessage = e => { if (e.data?.open === id) { clearTimeout(timer); ch.close(); done(true); } };
    ch.postMessage({ ask: id });
  });
}
export function answerDraftQueries(current: () => string) {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = e => { if (typeof e.data?.ask === "string" && e.data.ask === current()) ch.postMessage({ open: e.data.ask }); };
  return () => ch.close();
}
// The old single autosave becomes a normal draft once, so nothing saved before this change is lost.
export function migrateLegacy(store: Storage = localStorage) {
  const raw = store.getItem(LEGACY_KEY); if (!raw) return;
  try { saveDraft(newDraftId(), parseTapestry(JSON.parse(raw)), store); } catch { /* damaged: dropped */ }
  store.removeItem(LEGACY_KEY);
}
