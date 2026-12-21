"use client";

import * as React from "react";
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import type { VariantProps } from "class-variance-authority";

import { toggleVariants } from "@/components/ui/toggle";
import { haptic } from "@/lib/haptic";
import { cn } from "@/lib/utils";

const ToggleGroupContext = React.createContext<VariantProps<typeof toggleVariants>>({ variant: "chip" });

function ToggleGroup({
  className,
  variant,
  children,
  ...props
}: ToggleGroupPrimitive.Props & VariantProps<typeof toggleVariants>) {
  return (
    <ToggleGroupPrimitive
      data-slot="toggle-group"
      data-variant={variant}
      className={cn("group/toggle-group flex w-fit items-center gap-2 data-[orientation=vertical]:w-full data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch data-[variant=nav]:gap-0.5 data-[variant=nav]:rounded-frame data-[variant=nav]:bg-tray data-[variant=nav]:p-1", className)}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ variant }}>{children}</ToggleGroupContext.Provider>
    </ToggleGroupPrimitive>
  );
}

function ToggleGroupItem({
  className,
  variant,
  onClick,
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  const context = React.useContext(ToggleGroupContext);
  return (
    <TogglePrimitive
      data-slot="toggle-group-item"
      data-variant={context.variant || variant}
      className={cn(toggleVariants({ variant: context.variant || variant }), "shrink-0 focus:z-10 focus-visible:z-10 group-data-[orientation=vertical]/toggle-group:justify-start", className)}
      onClick={event => {
        haptic();
        onClick?.(event);
      }}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
