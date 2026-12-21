import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Loop's few type sizes: 16/600 page and section titles (−0.02em), 20/600 for the one big greeting.
const headingVariants = cva("font-heading text-balance text-foreground", {
  variants: {
    size: {
      display: "text-2xl font-semibold tracking-[-0.02em]",
      xl: "text-2xl font-semibold tracking-[-0.02em]",
      lg: "text-lg font-semibold tracking-[-0.02em]",
      md: "text-lg font-semibold tracking-[-0.02em]",
      sm: "text-base font-semibold",
    },
    tone: { default: "", inverse: "text-ink-foreground", muted: "text-muted-foreground" },
  },
  defaultVariants: { size: "md", tone: "default" },
});

type HeadingProps = React.ComponentProps<"h2"> & VariantProps<typeof headingVariants> & { as?: "h1" | "h2" | "h3" | "p" | "span" };

export function Heading({ as: Tag = "h2", size, tone, className, ...props }: HeadingProps) {
  return <Tag className={cn(headingVariants({ size, tone }), className)} {...props} />;
}

export { headingVariants };
