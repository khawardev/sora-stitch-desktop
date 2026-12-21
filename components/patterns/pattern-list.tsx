"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FolderOpen, PatternGrid as Grid3x3 } from "@/components/ui/icons";
import { Spinner as Loader2, Trash as Trash2 } from "@/components/ui/icons";
import { PENDING_PATTERN_KEY, writeCloudId } from "@/components/save-to-account";
import { Alert } from "@/components/ui/status-alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Frame } from "@/components/ui/frame-card";
import { List, ListRow } from "@/components/ui/list";

export type PatternSummary = { id: string; title: string; width: number; height: number; colours: number; updatedAt: string };

export function PatternList({ initial }: { initial: PatternSummary[] }) {
  const router = useRouter();
  const [patterns, setPatterns] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function open(id: string) {
    setBusy(id); setError("");
    try {
      const response = await fetch(`/api/patterns/${id}`);
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "The pattern couldn’t be opened.");
      // The editor picks this up on load (components/studio.tsx) and links the project to this saved pattern.
      sessionStorage.setItem(PENDING_PATTERN_KEY, JSON.stringify({ id, pattern: data.pattern.data }));
      router.push("/studio");
    } catch (e) { setError(e instanceof Error ? e.message : "The pattern couldn’t be opened."); setBusy(null); }
  }
  async function remove(id: string, title: string) {
    if (!window.confirm(`Delete “${title}” from your account? This can’t be undone.`)) return;
    setBusy(id); setError("");
    try {
      const response = await fetch(`/api/patterns/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "The pattern couldn’t be deleted.");
      if (localStorage.getItem("sorastitch-cloud-pattern-id") === id) writeCloudId(null);
      setPatterns(list => list.filter(p => p.id !== id));
    } catch (e) { setError(e instanceof Error ? e.message : "The pattern couldn’t be deleted."); }
    finally { setBusy(null); }
  }

  return (
    <Frame title="Saved patterns" padding={patterns.length ? "flush" : "default"} footer={<><span>Saved on this computer</span><span>{patterns.length}</span></>}>
      {error ? <div className="p-3"><Alert variant="error">{error}</Alert></div> : null}
      {patterns.length ? (
        <List>
          {patterns.map(p => (
            <ListRow key={p.id} leading={<Grid3x3 />} title={p.title}
              sub={`${p.width} × ${p.height} stitches · ${p.colours} colours · saved ${new Date(p.updatedAt).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })}`}
              trailing={<>
                <Button size="sm" variant="destructive-ghost" onClick={() => void remove(p.id, p.title)} disabled={busy !== null} aria-label={`Delete ${p.title}`}><Trash2 aria-hidden /></Button>
                <Button size="sm" variant="outline" onClick={() => void open(p.id)} disabled={busy !== null}>{busy === p.id ? <Loader2 className="animate-spin" aria-hidden /> : <FolderOpen aria-hidden />}Open</Button>
              </>} />
          ))}
        </List>
      ) : (
        <EmptyState icon={<Grid3x3 />} title="No saved patterns yet" description="In the pattern editor, choose “Save to account” to keep a chart here and open it on any device."
          action={<Button variant="outline" asChild><Link href="/studio">Open the pattern editor</Link></Button>} />
      )}
    </Frame>
  );
}
