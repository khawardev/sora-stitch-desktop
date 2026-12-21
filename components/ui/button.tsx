"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { Spinner } from "@/components/ui/icons";
import { haptic } from "@/lib/haptic";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-control text-base font-medium transition-[color,background-color,box-shadow] duration-150 ease-out outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "glass-ink transition-[filter,opacity] hover:brightness-[1.7] active:brightness-125 dark:hover:brightness-[0.88] dark:active:brightness-[0.8]",
        destructive: "bg-destructive text-white shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/40",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
        outline: "border border-border bg-panel shadow-[0_1px_2px_rgb(0_0_0/.05)] hover:bg-panel-hover active:bg-press",
        ghost: "text-muted-foreground hover:bg-chip-hover hover:text-foreground active:bg-press",
        link: "text-foreground underline-offset-4 hover:underline",
        // Quiet remove/delete action in rows and toolbars.
        "destructive-ghost": "text-destructive hover:bg-destructive/10 focus-visible:ring-destructive/40",
        // The one main action (Loop: ink button). Kept as its own name so call sites still read as the hero action.
        brand: "glass-ink transition-[filter,opacity] hover:brightness-[1.7] active:brightness-125 dark:hover:brightness-[0.88] dark:active:brightness-[0.8]",
        // Ink pill (the dark nav capsule and "Create" buttons in the references).
        ink: "bg-foreground text-background hover:bg-foreground/90",
        // Link inside the fixed deep-teal nav capsule on public pages.
        capsule: "text-ink-foreground hover:bg-white/10",
        // Loop sidebar row: muted until hovered; the current one gets the same soft wash, in ink.
        nav: "h-9 justify-start gap-2.5 px-2 font-normal text-muted-foreground hover:bg-chip-hover hover:text-foreground active:bg-press aria-[current=page]:bg-chip-hover aria-[current=page]:font-medium aria-[current=page]:text-foreground data-popup-open:bg-chip-hover data-popup-open:text-foreground",
        // Rectangular, card-like option (palette chip, style tile, list row action).
        tile: "h-auto rounded-control border bg-panel text-foreground hover:bg-panel-hover aria-pressed:border-foreground aria-pressed:bg-secondary",
      },
      size: {
        // After the "Download for macOS" reference: 12px radius, 10px gap, icon side 12px / text side 14px.
        // Default keeps the 36px control height shared with Input, Select and sidebar rows; lg is 40px.
        default: "h-9 gap-1.5 px-3.5 has-[>svg:first-child]:pr-3 has-[>svg:first-child]:pl-2.5",
        lg: "h-10 gap-2.5 px-4 has-[>svg:first-child]:pr-3.5 has-[>svg:first-child]:pl-3 [&_svg]:size-[18px]",
        // Full-width row, e.g. the workspace switcher at the top of the sidebar.
        row: "h-11 w-full justify-start gap-2.5 rounded-control px-2",
        sm: "h-8 gap-1.5 px-2.5 has-[>svg:first-child]:pl-2",
        pill: "h-7 rounded-full px-3",
        xl: "h-11 gap-2.5 px-5 text-lg [&_svg]:size-5",
        icon: "size-8",
        "icon-sm": "size-7",
        inline: "h-auto p-0",
      },
      fullWidth: { true: "w-full", false: "" },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      fullWidth: false,
    },
  },
);

function Button({
  className,
  variant,
  size,
  fullWidth,
  asChild = false,
  onClick,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, fullWidth, className }))} onClick={event => { haptic(); onClick?.(event); }} {...props} />;
}

/** A Button that shows a spinner in place of its content while `loading`, keeping its width, and can't be pressed then. */
function LoadingButton({ loading = false, disabled, className, children, ...props }: React.ComponentProps<typeof Button> & { loading?: boolean }) {
  return (
    <Button disabled={loading || disabled} aria-busy={loading || undefined} className={cn("relative", className)} {...props}>
      {loading ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner />
        </span>
      ) : null}
      <span className={cn("inline-flex items-center justify-center gap-[inherit]", loading && "invisible")}>{children}</span>
    </Button>
  );
}

export { Button, buttonVariants, LoadingButton };
