"use client";

import * as React from "react";
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { cva, type VariantProps } from "class-variance-authority";

import { haptic } from "@/lib/haptic";
import { cn } from "@/lib/utils";

// Inset Frame: `chip` = segmented tab (current one is raised on the tray); `nav` = section nav (same, squarer).
const toggleVariants = cva(
  "inline-flex cursor-pointer items-center gap-2 text-base font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        chip: "h-8 justify-center rounded-full bg-secondary px-3.5 text-foreground/85 transition-colors hover:bg-secondary-hover data-[pressed]:bg-info/14 data-[pressed]:text-info",
        nav: "h-8 justify-start rounded-control px-3 hover:text-foreground data-[pressed]:bg-panel data-[pressed]:text-foreground data-[pressed]:shadow-lift",
      },
    },
    defaultVariants: {
      variant: "chip",
    },
  },
);

function Toggle({
  className,
  variant,
  onClick,
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={cn(toggleVariants({ variant, className }))}
      onClick={event => {
        haptic();
        onClick?.(event);
      }}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };
