"use client";
import { useEffect, useState } from "react";

// The desktop app's update state (electron/main.js, via electron/preload.js). Null in a plain browser.
export type Release = { version: string; date?: string; notes: string };
export type UpdateState = {
  state: "idle" | "checking" | "uptodate" | "available" | "downloading" | "installing" | "error";
  current: string; latest: Release | null; releases: Release[]; progress: number; error: string; justUpdated: string | null; packaged: boolean;
};
type Bridge = { get(): Promise<UpdateState>; check(): Promise<void>; install(): Promise<void>; onChange(cb: (u: UpdateState) => void): () => void };
export const updatesBridge = () => (typeof window === "undefined" ? undefined : (window as { sora?: { updates?: Bridge } }).sora?.updates);

export function useUpdates() {
  const [upd, setUpd] = useState<UpdateState | null>(null);
  useEffect(() => {
    const bridge = updatesBridge();
    if (!bridge) return;
    bridge.get().then(setUpd, () => {});
    return bridge.onChange(setUpd);
  }, []);
  return upd;
}
