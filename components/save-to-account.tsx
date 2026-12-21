"use client";
import Link from "next/link";
import { useState } from "react";
import { Check, Spinner as Loader2, Upload as CloudUpload } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import type { Pattern } from "@/lib/types";

// The editor's link to a pattern saved in the account (lib/saved-patterns), kept per browser so a reload keeps
// saving to the same pattern. Cleared when the editor starts a different project.
export const CLOUD_ID_KEY = "sorastitch-cloud-pattern-id";
export const PENDING_PATTERN_KEY = "sorastitch-pending-pattern";
export const readCloudId = () => { try { return localStorage.getItem(CLOUD_ID_KEY); } catch { return null; } };
export const writeCloudId = (id: string | null) => { try { if (id) localStorage.setItem(CLOUD_ID_KEY, id); else localStorage.removeItem(CLOUD_ID_KEY); } catch { /* the link is a convenience */ } };

export function SaveToAccount({ pattern, cloudId, onSaved }: { pattern: Pattern; cloudId: string | null; onSaved: (id: string) => void }) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [message, setMessage] = useState("");
  async function save() {
    setState("saving"); setMessage("");
    try {
      let response = await fetch("/api/patterns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: cloudId ?? undefined, pattern }) });
      // The linked pattern was deleted elsewhere: save this one as new.
      if (response.status === 404 && cloudId) response = await fetch("/api/patterns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pattern }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "The pattern couldn't be saved. Please retry.");
      onSaved(data.pattern.id);
      setState("saved");
    } catch (error) { setState("error"); setMessage(error instanceof Error ? error.message : "The pattern couldn't be saved."); }
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <Button size="sm" variant="outline" onClick={() => void save()} disabled={state === "saving"}>
          {state === "saving" ? <Loader2 className="animate-spin" aria-hidden /> : state === "saved" ? <Check aria-hidden /> : <CloudUpload aria-hidden />}
          {cloudId ? "Update in account" : "Save to account"}
        </Button>
        <Link href="/patterns" className="text-base font-medium text-primary hover:underline">My patterns</Link>
      </div>
      {state === "error" ? <p role="alert" className="text-base text-destructive">{message}</p> : null}
    </div>
  );
}
