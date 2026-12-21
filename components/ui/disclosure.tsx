import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Native <details> with a "+ / −" marker. `inline` is the quieter one used inside a panel.
const disclosureVariants = cva(
  "group/disclosure min-w-0 [&>summary]:flex [&>summary]:cursor-pointer [&>summary]:list-none [&>summary]:items-center [&>summary]:gap-3 [&>summary::-webkit-details-marker]:hidden [&>summary]:after:ml-auto [&>summary]:after:text-xl [&>summary]:after:leading-none [&>summary]:after:font-normal [&>summary]:after:text-primary [&>summary]:after:content-['+'] open:[&>summary]:after:content-['−']",
  {
    variants: {
      variant: {
        default: "[&>summary]:text-sm [&>summary]:font-semibold",
        inline: "py-3 [&>summary]:text-sm [&>summary]:font-medium",
        section: "border-b pb-5 [&>summary]:text-sm [&>summary]:font-medium",
        // Inset Frame, like ToolPanel: title row on the tray, the open content on a white panel.
        frame: "rounded-frame bg-tray p-1 [&>summary]:min-h-10 [&>summary]:pr-3 [&>summary]:pl-2.5 [&>summary]:text-sm [&>summary]:font-semibold [&>:not(summary)]:rounded-panel [&>:not(summary)]:bg-panel [&>:not(summary)]:p-4 [&>:not(summary)]:shadow-panel",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function Disclosure({ summary, meta, variant, className, children, ...props }: Omit<React.ComponentProps<"details">, "summary"> & VariantProps<typeof disclosureVariants> & { summary: React.ReactNode; meta?: React.ReactNode }) {
  return (
    <details className={cn(disclosureVariants({ variant }), className)} {...props}>
      <summary>{summary}{meta ? <span className="text-xs font-normal text-muted-foreground max-lg:hidden">{meta}</span> : null}</summary>
      {children}
    </details>
  );
}
