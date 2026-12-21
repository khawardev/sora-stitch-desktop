import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Heading } from "@/components/ui/heading";
import { cn } from "@/lib/utils";

// Every tool screen: a settings column, the workspace, and optionally a side column, on the white page panel.
// `fill` pins it to the page height on desktop so each column scrolls on its own (the chart editor).
const PAGE = "mx-auto w-full max-w-[1080px] gap-3 p-4 pb-10 min-[1000px]:p-8 lg:items-start [&>[data-head]]:col-span-full [&>[data-head]]:mb-1 [&>aside]:p-0 [&>aside]:lg:overflow-visible [&>section]:max-w-none [&>section]:gap-3 [&>section]:p-0 [&>section]:lg:overflow-visible content-start";
const toolLayoutVariants = cva("flex min-h-full flex-col lg:grid", {
  variants: {
    columns: {
      one: "lg:grid-cols-1",
      two: "lg:grid-cols-[320px_minmax(0,1fr)]",
      // Canvas tools: too wide for the 1080 page column; capped at 1440 and centred on big screens. The side columns
      // are --cl / --cr so a page can slide one shut (side-panels.tsx sideColumns).
      three: "lg:mx-auto lg:w-full lg:max-w-[1440px] lg:grid-cols-[var(--cl)_minmax(0,1fr)_var(--cr)] [--cl:300px] [--cr:320px] xl:[--cl:336px] xl:[--cr:372px] lg:transition-[grid-template-columns] lg:duration-300 lg:ease-out",
      // Workspace first, gallery on the right (Ideas).
      aside: "lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]",
      // Loop page for tools without a canvas: centred 1080px; the title ([data-head]) across the top, then the
      // side column (1/3) beside the workspace (2/3). Stacks on narrow windows.
      page: PAGE + " lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]",
      // Same, workspace first (2/3) with a gallery column on the right (1/3): Ideas.
      pageAside: PAGE + " lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]",
    },
    // overflow-clip: a focused field or scrollIntoView could scroll a hidden box. contain:paint: the side columns' long
    // content otherwise still counted toward the page's scroll height, so a wheel flick scrolled the whole editor away.
    fill: { true: "lg:h-full lg:grid-rows-[minmax(0,1fr)] lg:overflow-clip lg:[contain:paint]", false: "" },
  },
  defaultVariants: { columns: "two", fill: false },
});

export function ToolLayout({ columns, fill, className, ...props }: React.ComponentProps<"div"> & VariantProps<typeof toolLayoutVariants>) {
  return <div className={cn(toolLayoutVariants({ columns, fill }), className)} {...props} />;
}

/** A side column of panels. Scrolls on its own inside a `fill` layout. `roomy` is for loose content without panels (a gallery). */
export function ToolSidebar({ roomy, className, ...props }: React.ComponentProps<"aside"> & { roomy?: boolean }) {
  return <aside className={cn("flex min-h-0 min-w-0 flex-col lg:overflow-y-auto lg:overscroll-contain", roomy ? "gap-4 p-4 min-[1000px]:p-6" : "gap-3 p-3", className)} {...props} />;
}

/** One block in a side column, as an Inset Frame: heading row on the tray, controls on the panel inside. */
export function ToolPanel({ title, meta, className, children, ...props }: Omit<React.ComponentProps<"section">, "title"> & { title?: React.ReactNode; meta?: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col rounded-frame bg-tray p-1" {...props}>
      {title || meta ? (
        <div className="flex min-h-10 items-center justify-between gap-3 py-1 pr-1 pl-2.5">
          {title ? <h2 className="text-sm font-semibold tracking-[-0.01em]">{title}</h2> : null}
          {meta ? <div className="flex items-center gap-2 text-sm text-muted-foreground tabular-nums">{meta}</div> : null}
        </div>
      ) : null}
      <div className={cn("flex min-w-0 flex-col gap-3 rounded-panel bg-panel p-4 shadow-panel", className)}>{children}</div>
    </section>
  );
}

/** Secondary tool controls, kept available without taking space from the main workflow. */
export function ToolDisclosure({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group min-w-0 rounded-frame bg-tray p-1">
      <summary className="flex min-h-10 cursor-pointer items-center rounded-control pl-2.5 text-sm font-semibold tracking-[-0.01em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{title}</summary>
      <div className="grid gap-3 rounded-panel bg-panel p-4 shadow-panel">{children}</div>
    </details>
  );
}

/** The main column. `canvas` drops the padding to a thin gutter so a canvas gets the room. */
export function ToolWorkspace({ canvas, className, ...props }: React.ComponentProps<"section"> & { canvas?: boolean }) {
  return <section className={cn("flex min-h-0 min-w-0 flex-col gap-5 lg:overflow-y-auto", canvas ? "relative p-2 lg:px-5" : "mx-auto w-full max-w-[784px] p-4 min-[1000px]:p-8", className)} {...props} />;
}

/** Title and one line at the top of a workspace, actions on the right. */
export function ToolHeading({ title, description, children }: { title: React.ReactNode; description?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div data-head className="flex flex-wrap items-end justify-between gap-4">
      <div className="grid max-w-2xl gap-2">
        <Heading as="h1" size="md">{title}</Heading>
        {description ? <p className="text-muted-foreground">{description}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

/** Muted helper line under a control. */
export function Hint({ className, ...props }: React.ComponentProps<"p">) {
  return <p className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

/** The strip above a canvas: tools on the left, view controls on the right. */
export function CanvasToolbar({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mb-2 flex min-h-12 shrink-0 flex-wrap items-center gap-1 rounded-panel bg-tray px-2 py-1.5", className)} {...props} />;
}
