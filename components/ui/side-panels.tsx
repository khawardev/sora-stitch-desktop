"use client";

import { ChevronLeft, ChevronRight } from "@/components/ui/icons";
import { useStored } from "@/lib/use-stored";
import { cn } from "@/lib/utils";

type Side = "left" | "right";
export type SidePanels = { left: boolean; right: boolean; toggle: (side: Side) => void };

// Canvas pages: show or hide each side column; remembered per page on this computer. Stored as "LR" flags, e.g. "10".
export function useSidePanels(key: string): SidePanels {
  const [flags, setFlags] = useStored(key, "11");
  const left = flags[0] !== "0", right = flags[1] !== "0";
  const toggle = (side: Side) => setFlags(side === "left" ? `${left ? 0 : 1}${right ? 1 : 0}` : `${left ? 1 : 0}${right ? 0 : 1}`);
  return { left, right, toggle };
}

/** ToolLayout className: collapses the hidden columns of the "three" layout (it animates the column widths). */
export const sideColumns = ({ left, right }: { left: boolean; right: boolean }) => cn(!left && "[--cl:0px]!", !right && "[--cr:0px]!");

/**
 * Props for a side column: while it slides shut its panels keep their width (clipped, fading out), so nothing reflows.
 * Widths are the "three" columns minus the column's 12px padding each side.
 */
export function sideProps(panels: SidePanels, side: Side) {
  const shown = panels[side];
  return {
    inert: !shown,
    className: cn(
      "transition-opacity duration-300 lg:overflow-x-hidden",
      side === "left" ? "lg:[&>*]:min-w-[276px] xl:[&>*]:min-w-[312px]" : "lg:[&>*]:min-w-[296px] xl:[&>*]:min-w-[348px]",
      !shown && "max-lg:hidden lg:opacity-0",
    ),
  };
}

/** Tabs on the canvas edges, half way down: hide or bring back the side columns. Desktop layout only. */
export function SideHandles({ panels }: { panels: SidePanels }) {
  return (["left", "right"] as const).map(side => {
    const shown = panels[side], label = `${shown ? "Hide" : "Show"} ${side} panel`;
    const Icon = (side === "left") === shown ? ChevronLeft : ChevronRight;
    return (
      <button key={side} type="button" aria-label={label} title={label} aria-expanded={shown} onClick={() => panels.toggle(side)}
        className={cn("absolute top-1/2 z-20 grid h-14 w-4 -translate-y-1/2 cursor-pointer place-items-center bg-tray text-muted-foreground shadow-panel transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring max-lg:hidden",
          side === "left" ? "left-0 rounded-r-control" : "right-0 rounded-l-control")}>
        <Icon size={14} strokeWidth={2} />
      </button>
    );
  });
}
