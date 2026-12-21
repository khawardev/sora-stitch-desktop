"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "@/lib/utils";

/** Single-value slider: muted track, foreground fill, pill thumb. */
function Slider({ className, ...props }: SliderPrimitive.Root.Props<number>) {
  return (
    <SliderPrimitive.Root data-slot="slider" className={cn("w-full data-disabled:opacity-50", className)} {...props}>
      <SliderPrimitive.Control className="flex h-6 w-full cursor-pointer touch-none items-center select-none">
        <SliderPrimitive.Track className="h-1.5 w-full rounded-full bg-muted">
          <SliderPrimitive.Indicator className="rounded-full bg-foreground" />
          <SliderPrimitive.Thumb className="h-4 w-8 rounded-full border-2 border-muted bg-foreground shadow-sm ring-muted outline-none transition-[color,box-shadow] hover:ring-4 focus-visible:ring-4" />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
