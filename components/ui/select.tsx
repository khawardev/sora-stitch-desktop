"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { Check, ChevronDown } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

type Option = ReactElement<{ value: string | number; children?: ReactNode }>;

const text = (node: ReactNode): string => (typeof node === "string" || typeof node === "number" ? String(node) : Array.isArray(node) ? node.map(text).join("") : "");

/**
 * reui c-select-15: the list opens over the trigger with the picked item aligned to it.
 * Options are written as `<option value>label</option>` children; the label may include an icon (e.g. a platform mark),
 * shown in the list and the trigger, while its text drives type-to-search.
 */
export function Select({ value, onValueChange, className, popupClassName, children, ...props }: { value: string; onValueChange: (value: string) => void; className?: string; popupClassName?: string; children: ReactNode; "aria-label"?: string }) {
  const items = Children.toArray(children)
    .filter((child): child is Option => isValidElement(child))
    .map(child => ({ value: String(child.props.value), label: text(child.props.children), node: child.props.children }));

  return (
    <SelectPrimitive.Root items={items} value={value} onValueChange={next => next !== null && onValueChange(next)}>
      <SelectPrimitive.Trigger
        {...props}
        className={cn(
          "flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-control border bg-popover pr-2.5 pl-3 text-base shadow-xs outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-border dark:bg-background/60",
          className,
        )}
      >
        {/* contain:inline-size: a long label truncates instead of setting the trigger's minimum width (and widening its column). */}
        <SelectPrimitive.Value className="flex min-w-0 flex-1 items-center gap-2 truncate [contain:inline-size]">{(current: string) => items.find(item => item.value === current)?.node}</SelectPrimitive.Value>
        <SelectPrimitive.Icon className="shrink-0 text-muted-foreground">
          <ChevronDown size={16} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner alignItemWithTrigger sideOffset={4} className="z-50 outline-none">
          <SelectPrimitive.Popup className={cn("max-h-(--available-height) min-w-(--anchor-width) origin-(--transform-origin) overflow-y-auto rounded-panel bg-popover p-1 text-popover-foreground shadow-lift outline-none transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0", popupClassName)}>
            <SelectPrimitive.List>
              {items.map(item => (
                <SelectPrimitive.Item
                  key={item.value}
                  value={item.value}
                  className="flex h-9 cursor-pointer items-center gap-2 rounded-control pr-2 pl-2.5 text-base outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                >
                  <SelectPrimitive.ItemText className="flex min-w-0 flex-1 items-center gap-2 truncate">{item.node}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="shrink-0">
                    <Check size={16} />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
