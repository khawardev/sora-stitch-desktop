import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const cardVariants = cva(
  "group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-panel bg-card py-(--card-spacing) text-base text-card-foreground [--card-spacing:--spacing(5)] has-data-[slot=card-footer]:pb-0 has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(3)] data-[size=sm]:has-data-[slot=card-footer]:pb-0 *:[img:first-child]:rounded-t-panel *:[img:last-child]:rounded-b-panel",
  {
    variants: {
      variant: {
        default: "ring-1 ring-foreground/10",
        // Graph-paper action card (dashboard "Actions").
        grid: "bg-grid bg-muted ring-1 ring-foreground/10",
        // Ink outline with an offset slab (Chainly showcase cards, polaroids).
        hard: "border-[1.5px] border-brand-foreground shadow-hard-lg",
        // Interactive card: lifts on hover. Use on a Link via the `asChild`-free wrapper pattern.
        link: "ring-1 ring-foreground/10 transition-shadow hover:shadow-lift",
        // Dark feature band (Chainly's teal section); stays teal in both themes.
        ink: "bg-ink text-ink-foreground dark:bg-app",
        // Big rounded showcase panel (landing hero, CTA): ink outline and the large offset slab.
        showcase: "rounded-[32px] border-[1.5px] border-brand-foreground bg-background shadow-hard-lg",
      },
    },
    defaultVariants: { variant: "default" },
  }
)

function Card({
  className,
  size = "default",
  variant,
  ...props
}: React.ComponentProps<"div"> & { size?: "default" | "sm" } & VariantProps<typeof cardVariants>) {
  return (
    <div
      data-slot="card"
      data-size={size}
      className={cn(cardVariants({ variant }), className)}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-panel px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)",
        className
      )}
      {...props}
    />
  )
}

// `lg` for action-card titles, `stat` for a big number.
function CardTitle({ className, size = "default", ...props }: React.ComponentProps<"div"> & { size?: "default" | "lg" | "stat" }) {
  return (
    <div
      data-slot="card-title"
      className={cn(
        "flex items-center gap-2 font-heading leading-snug font-semibold",
        size === "stat" ? "items-baseline text-3xl tabular-nums" : size === "lg" ? "text-2xl tracking-tight" : "text-lg group-data-[size=sm]/card:text-base",
        className
      )}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("text-base text-muted-foreground", className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-(--card-spacing)", className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex items-center gap-2 rounded-b-panel border-t bg-muted/50 p-(--card-spacing)",
        className
      )}
      {...props}
    />
  )
}

export {
  Card,
  cardVariants,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
}
