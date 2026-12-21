import { cva, type VariantProps } from "class-variance-authority";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

// After shadcn's button-group (base-nova): buttons join into one control, inner corners squared.
// Counted with first/last-of-type on `button`, not first/last-child: an open base-ui Menu puts focus-guard <span>s around its trigger,
// which made the ▾ "not last" and squared its outer corners.
const buttonGroupVariants = cva("flex w-fit items-stretch has-[>[data-slot=button-group]]:gap-2 [&>*]:focus-visible:relative [&>*]:focus-visible:z-10", {
  variants: {
    orientation: {
      horizontal: "[&>button:not(:first-of-type)]:rounded-l-none [&>button:not(:first-of-type)]:border-l-0 [&>button:not(:last-of-type)]:rounded-r-none",
      vertical: "flex-col [&>button:not(:first-of-type)]:rounded-t-none [&>button:not(:first-of-type)]:border-t-0 [&>button:not(:last-of-type)]:rounded-b-none",
    },
  },
  defaultVariants: { orientation: "horizontal" },
});

function ButtonGroup({ className, orientation, ...props }: React.ComponentProps<"div"> & VariantProps<typeof buttonGroupVariants>) {
  return <div role="group" data-slot="button-group" data-orientation={orientation} className={cn(buttonGroupVariants({ orientation }), className)} {...props} />;
}

/** Hairline between two filled buttons (outline buttons don't need one). Transparent, so the surface behind shows as the line and reads on any button colour. */
function ButtonGroupSeparator({ className, orientation = "vertical", ...props }: React.ComponentProps<typeof Separator>) {
  return <Separator data-slot="button-group-separator" orientation={orientation} className={cn("relative m-0 bg-transparent data-vertical:h-auto", className)} {...props} />;
}

export { ButtonGroup, ButtonGroupSeparator, buttonGroupVariants };
