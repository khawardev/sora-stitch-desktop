import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Page-width wrapper with the site gutter (16px on phones). Every page uses this instead of its own max-width.
const containerVariants = cva("mx-auto w-full px-4 sm:px-6 lg:px-8", {
  variants: { size: { sm: "max-w-md", md: "max-w-3xl", lg: "max-w-5xl", xl: "max-w-7xl" } },
  defaultVariants: { size: "xl" },
});
export function Container({ className, size, ...props }: React.ComponentProps<"div"> & VariantProps<typeof containerVariants>) {
  return <div className={cn(containerVariants({ size, className }))} {...props} />;
}

const sectionVariants = cva("flex flex-col", {
  variants: { space: { default: "gap-8 py-16 sm:py-20", tight: "gap-6 py-10", page: "gap-4 py-6 sm:py-8" } },
  defaultVariants: { space: "default" },
});
export function Section({ className, space, ...props }: React.ComponentProps<"section"> & VariantProps<typeof sectionVariants>) {
  return <section className={cn(sectionVariants({ space, className }))} {...props} />;
}

// The body of a signed-in page under the top bar: one padded column, optionally capped in width.
const pageVariants = cva("mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6", {
  variants: { size: { md: "max-w-3xl", lg: "max-w-5xl", xl: "max-w-7xl" } },
  defaultVariants: { size: "xl" },
});
export function Page({ className, size, ...props }: React.ComponentProps<"main"> & VariantProps<typeof pageVariants>) {
  return <main className={cn(pageVariants({ size, className }))} {...props} />;
}

// Intro row of a page: optional heading (the top bar already names the page), one-line description, actions on the right.
export function PageHeader({ title, description, actions }: { title?: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex flex-col gap-1">
        {title ? <h2 className="text-2xl font-medium">{title}</h2> : null}
        {description ? <p className="text-base text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}
