"use client";

import { useSyncExternalStore } from "react";

// Per-window UI choices (sidebar hidden, expanded tools, canvas side panels) in localStorage; the server renders the defaults.
const listeners = new Set<() => void>();
export function useStored(key: string, fallback: string): [string, (value: string) => void] {
  const value = useSyncExternalStore(
    cb => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } },
    () => fallback,
  );
  return [value, next => { try { localStorage.setItem(key, next); } catch {} listeners.forEach(l => l()); }];
}
