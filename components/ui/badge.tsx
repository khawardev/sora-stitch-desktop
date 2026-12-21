import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  // Inset Frame status pill (vibrant.design/components/Badge): 22px, radius-chip 6px, 13/500, no border, 12% tint.
  "inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-md px-2 text-[13px] font-medium transition-colors focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground shadow-sm hover:bg-primary/80",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/80",
        outline: "bg-panel text-foreground shadow-panel",
        info: "bg-info/12 text-info",
        success: "bg-success/12 text-success",
        danger: "bg-destructive/12 text-destructive",
        warning: "bg-warning/12 text-warning",
        // Soft badge: a panel pill with the ring, for counts beside a nav item or heading.
        count: "bg-panel text-muted-foreground tabular-nums shadow-panel",
        // A suggestion the user can click to add (render on a <button> via badgeVariants).
        dashed: "border border-dashed border-input bg-panel text-foreground hover:bg-panel-hover",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
    icon?: React.ReactNode
    /** Green "live" dot before the label. */
    live?: boolean
  }

function Badge({ className, variant, icon, live, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props}>
      {live && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-success" />}
      {icon &&<span aria-hidden="true" className="inline-flex size-3.5 shrink-0 items-center justify-center [&_svg]:size-full [&_img]:size-full">{icon}</span>}
      {children}
    </span>
  )
}

export { Badge, badgeVariants }
