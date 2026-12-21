import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Inset Frame: a tray (16px, 4px pad) holding one panel (12px). Header and footer sit on the tray. */
export function Frame({ id, float, fill, className, children }: { id?: string; float?: boolean; fill?: boolean; className?: string; children: ReactNode }) {
  return <div id={id} className={cn("flex min-w-0 flex-col overflow-hidden rounded-frame bg-tray p-1 text-foreground", float && "shadow-frame", fill && "size-full", className)}>{children}</div>;
}

export function FrameHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return <div className="flex min-h-11 items-center justify-between gap-3 py-1.5 pr-1 pl-3">
    <div className="min-w-0 truncate text-base font-medium">{title}</div>
    {children ? <div className="flex shrink-0 items-center gap-1 text-base text-muted-foreground tabular-nums">{children}</div> : null}
  </div>;
}

export function FramePanel({ flush, children }: { flush?: boolean; children: ReactNode }) {
  return <div className={cn("relative min-h-0 min-w-0 flex-1 rounded-panel bg-panel shadow-panel", flush ? "overflow-hidden" : "p-4")}>{children}</div>;
}

export function FrameFooter({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-between gap-3 px-3 pt-2 pb-1 text-base text-muted-foreground [&>*]:min-w-0 [&>*]:truncate">{children}</div>;
}

/** Dashed box inside a panel: title, one line, one outline action. */
export function EmptyState({ title, description, action }: { title: ReactNode; description: ReactNode; action?: ReactNode }) {
  return <div className="grid justify-items-center rounded-control border border-dashed border-border px-5 py-10 text-center">
    <p className="text-base font-medium">{title}</p>
    <p className="mt-2 max-w-80 text-base text-pretty text-muted-foreground">{description}</p>
    {action ? <div className="mt-4">{action}</div> : null}
  </div>;
}

/** Settings row inside a flush panel: label on the left, control (and its hint) on the right. */
export function FrameRow({ label, description, hint, children, align = "center" }: { label: ReactNode; description?: ReactNode; hint?: ReactNode; children: ReactNode; align?: "center" | "start" }) {
  return <div className={cn("grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-6", align === "center" ? "md:items-center" : "md:items-start")}>
    <div className="grid gap-0.5">
      <span className="text-base font-medium">{label}</span>
      {description ? <span className="text-base text-muted-foreground">{description}</span> : null}
    </div>
    <div className="grid min-w-0 gap-2">
      {children}
      {hint ? <p className="text-base text-muted-foreground">{hint}</p> : null}
    </div>
  </div>;
}

/** Rows divided by hairlines, the content of a flush FramePanel. */
export function FrameRows({ children }: { children: ReactNode }) {
  return <div className="divide-y">{children}</div>;
}
