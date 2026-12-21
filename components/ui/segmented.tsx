"use client";
import * as React from "react";
import { cn } from "@/lib/utils";

export type TabItem<T extends string> = { value: T; label: string; icon?: React.ReactNode };

// The app's one tab control (segmented pill). Triggers keep their width and scroll sideways inside the pill
// when they don't fit. The parent renders each panel with `tabPanelProps(id, value)`; `panels={false}` for a
// plain value switch with no panels.
export function Tabs<T extends string>({ id, items, value, onValueChange, className, panels = true }: { id: string; items: TabItem<T>[]; value: T; onValueChange: (value: T) => void; className?: string; panels?: boolean }) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  function onKeyDown(e: React.KeyboardEvent, index: number) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + items.length) % items.length;
    onValueChange(items[next].value);
    refs.current[next]?.focus();
  }
  return (
    <div role="tablist" className={cn("inline-flex max-w-full gap-1 overflow-x-auto overscroll-x-contain rounded-frame bg-tray p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
      {items.map((item, index) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            ref={el => { refs.current[index] = el; }}
            type="button"
            role="tab"
            id={`${id}-tab-${item.value}`}
            aria-selected={selected}
            aria-controls={panels ? `${id}-panel-${item.value}` : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={e => { onValueChange(item.value); e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" }); }}
            onKeyDown={e => onKeyDown(e, index)}
            className={cn(
              "inline-flex h-8 flex-[1_0_auto] items-center justify-center gap-2 whitespace-nowrap rounded-panel px-3 text-base font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0",
              selected && "bg-panel text-foreground shadow-lift"
            )}
          >
            {item.icon}
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

export function tabPanelProps(id: string, value: string) {
  return { role: "tabpanel" as const, id: `${id}-panel-${value}`, "aria-labelledby": `${id}-tab-${value}` };
}
