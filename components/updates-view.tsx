"use client";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Frame } from "@/components/ui/frame-card";
import { Refresh } from "@/components/ui/icons";
import { updatesBridge, useUpdates, type Release } from "@/lib/use-updates";

// Loop's Updates page: this version and the newest one with an install button, then every release's notes.
const day = (d?: string) => (d ? new Date(d).toLocaleDateString("en", { month: "long", day: "numeric", year: "numeric" }) : "");

function Notes({ notes }: { notes: string }) {
  return (
    <div className="grid gap-1 text-muted-foreground">
      {notes.split("\n").map((line, i) => line.startsWith("### ") ? <h3 key={i} className="mt-2 font-semibold text-foreground">{line.slice(4)}</h3>
        : line.startsWith("- ") ? <p key={i} className="pl-3 before:mr-2 before:text-faint before:content-['•']">{line.slice(2).replace(/\*\*/g, "")}</p>
        : <p key={i}>{line.replace(/\*\*/g, "")}</p>)}
    </div>
  );
}

export function UpdatesView() {
  const upd = useUpdates(), bridge = updatesBridge();
  if (!bridge) return <EmptyState title="Updates come with the desktop app" description="Open SoraStitch from your Applications folder to see and install new versions." />;
  if (!upd) return null;
  const busy = upd.state === "checking" || upd.state === "downloading" || upd.state === "installing";
  const status = upd.state === "available" ? `SoraStitch ${upd.latest?.version} is available.`
    : upd.state === "downloading" ? `Downloading ${upd.latest?.version}… ${upd.progress}%`
    : upd.state === "installing" ? "Installing… SoraStitch will reopen."
    : upd.state === "checking" ? "Checking for updates…"
    : upd.state === "error" ? upd.error
    : !upd.packaged ? "Updates install in the installed app, not in dev."
    : "You have the latest version.";
  return (
    <div className="grid gap-3">
      <Frame title="This app" actions={<Button variant="ghost" size="sm" disabled={busy} onClick={() => bridge.check()}><Refresh />Check now</Button>}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="grid min-w-0 flex-1 gap-0.5">
            <div className="font-medium">Version {upd.current}{upd.justUpdated ? " · just updated" : ""}</div>
            <div className={upd.state === "error" ? "text-destructive" : "text-muted-foreground"}>{status}</div>
          </div>
          {upd.state === "available" ? <Button onClick={() => bridge.install()}>Install and restart</Button> : null}
        </div>
        {upd.state === "downloading" ? <div className="h-1.5 overflow-hidden rounded-full bg-chip-hover"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${upd.progress}%` }} /></div> : null}
        {upd.state === "available" && upd.error ? <p className="text-destructive">{upd.error}</p> : null}
      </Frame>
      <Frame title="What’s new" padding="flush">
        {upd.releases.length ? upd.releases.map((r: Release) => (
          <div key={r.version} className="grid gap-1.5 border-border p-4 not-first:border-t">
            <div className="flex flex-wrap items-center gap-2"><b className="font-semibold">SoraStitch {r.version}</b><span className="text-xs text-muted-foreground">{day(r.date)}</span>
              {r.version === upd.current ? <span className="rounded-md bg-chip-hover px-2 py-0.5 text-xs font-medium text-muted-foreground">Installed</span> : null}</div>
            {r.notes ? <Notes notes={r.notes} /> : null}
          </div>
        )) : <div className="p-4"><EmptyState title="No releases yet" description="Release notes appear here after the first release." /></div>}
      </Frame>
    </div>
  );
}
