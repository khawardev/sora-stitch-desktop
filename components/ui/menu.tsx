"use client";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { haptic } from "@/lib/haptic";
import type { ReactElement, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Dropdown of actions. `trigger` is the element that opens it (usually a Button). */
export function Menu({ trigger, align = "end", children }: { trigger: ReactElement; align?: "start" | "end"; children: ReactNode }) {
  return (
    <MenuPrimitive.Root>
      <MenuPrimitive.Trigger render={trigger} />
      <MenuPrimitive.Portal>
        <MenuPrimitive.Positioner sideOffset={6} align={align} className="z-50 outline-none">
          <MenuPrimitive.Popup className="min-w-48 origin-(--transform-origin) rounded-panel bg-popover p-1 shadow-frame outline-none ring-1 ring-black/5 transition-[scale,opacity] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 dark:ring-white/10 [box-shadow:0_8px_24px_rgb(0_0_0/0.12),var(--shadow-panel)]">
            {children}
          </MenuPrimitive.Popup>
        </MenuPrimitive.Positioner>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}

export function MenuItem({ onClick, destructive, children, disabled }: { onClick: () => void; destructive?: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <MenuPrimitive.Item
      disabled={disabled}
      onClick={() => {
        haptic();
        onClick();
      }}
      className={cn(
        "flex h-8 cursor-pointer items-center gap-2 rounded-control px-2.5 text-base outline-none select-none data-disabled:cursor-not-allowed data-disabled:opacity-50 data-highlighted:bg-accent [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
        destructive && "text-destructive [&_svg]:text-destructive",
      )}
    >
      {children}
    </MenuPrimitive.Item>
  );
}

export function MenuSeparator() {
  return <MenuPrimitive.Separator className="mx-1 my-1 h-px bg-border" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2.5 pt-1.5 pb-1 text-base text-muted-foreground">{children}</div>;
}
