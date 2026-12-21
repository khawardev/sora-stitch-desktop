import * as React from "react";
import { cn } from "@/lib/utils";

// What a panel shows before it has content: a dashed box with a title, one line, and the one action that fills it.
// `plain` drops the dashed box when the empty state already sits inside a card.
export function EmptyState({ icon, title, description, action, variant = "dashed", className }: { icon?: React.ReactNode; title: React.ReactNode; description: React.ReactNode; action?: React.ReactNode; variant?: "dashed" | "plain"; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-5 py-10 text-center", variant === "dashed" && "rounded-panel border border-dashed border-input", className)}>
      {icon ? <span className="text-primary [&_svg]:size-6">{icon}</span> : null}
      <p className="text-base font-medium text-foreground">{title}</p>
      <p className="max-w-sm text-base text-muted-foreground">{description}</p>
      {action ? <div className="mt-2 flex justify-center gap-2">{action}</div> : null}
    </div>
  );
}
