import type { ReactNode } from "react";

/** Joined row of numbers, divided by hairlines (the "Visitors · Pageviews · …" strip). */
export function StatGrid({ children }: { children: ReactNode }) {
  // gap-px over a border-coloured fill draws the inner hairlines.
  return <div className="grid grid-cols-2 gap-px overflow-hidden rounded-panel bg-border shadow-panel lg:grid-cols-4">{children}</div>;
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint: string }) {
  return (
    <div className="grid gap-1 bg-panel p-4">
      <p className="text-base text-muted-foreground">{label}</p>
      <p className="text-2xl font-medium tabular-nums">{value}</p>
      <p className="text-base text-muted-foreground">{hint}</p>
    </div>
  );
}
