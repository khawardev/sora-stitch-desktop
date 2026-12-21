import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

// Rows inside a flush panel: hairline dividers, title then a muted sub-line, trailing meta or action on the right.
// With `href` the whole row is a link.
export function List({ className, ...props }: React.ComponentProps<"ul">) {
  return <ul className={cn("flex flex-col divide-y", className)} {...props} />;
}

export function ListRow({ title, sub, leading, trailing, href, className }: { title: React.ReactNode; sub?: React.ReactNode; leading?: React.ReactNode; trailing?: React.ReactNode; href?: string; className?: string }) {
  const body = (
    <>
      {leading ? <span className="shrink-0 text-muted-foreground">{leading}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{title}</span>
        {sub ? <span className="text-muted-foreground">{sub}</span> : null}
      </span>
      {trailing ? <span className="flex shrink-0 items-center gap-2 text-muted-foreground">{trailing}</span> : null}
    </>
  );
  const row = "flex items-center gap-3 px-4 py-3 text-base";
  return (
    <li className={className}>
      {href ? <Link href={href} className={cn(row, "transition-colors hover:bg-panel-hover focus-visible:bg-panel-hover")}>{body}</Link> : <div className={row}>{body}</div>}
    </li>
  );
}
