"use client";

import { cn } from "@/lib/utils";

/** Left-hand section list on settings-style pages: the current one is a raised panel on the tray. */
export function SectionNav<T extends string>({ value, onChange, items, label }: { value: T; onChange: (value: T) => void; items: { value: T; label: string; icon?: React.ReactNode }[]; label: string }) {
  return (
    <nav aria-label={label} className="flex gap-0.5 overflow-x-auto rounded-frame bg-tray p-1 md:flex-col">
      {items.map(item => (
        <button
          key={item.value}
          type="button"
          aria-current={item.value === value ? "page" : undefined}
          onClick={() => onChange(item.value)}
          className={cn(
            "flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-panel [&_svg]:size-4 px-3 text-base font-medium whitespace-nowrap transition-[color,background-color,box-shadow]",
            item.value === value ? "bg-panel text-foreground shadow-lift" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item.icon}
          {item.label}
        </button>
      ))}
    </nav>
  );
}
