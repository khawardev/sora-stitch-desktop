import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { CircleAlert, CircleTick as CircleCheck, Info, Close as X } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

const alertVariants = cva("flex items-start gap-3 rounded-control px-4 py-3 text-base text-foreground [&_svg]:mt-1 [&_svg]:size-4 [&_svg]:shrink-0", {
  variants: {
    variant: {
      info: "bg-muted [&_svg]:text-muted-foreground",
      success: "bg-success/12 [&_svg]:text-success",
      error: "bg-destructive/12 [&_svg]:text-destructive",
    },
  },
  defaultVariants: { variant: "info" },
});
const icons = { info: Info, success: CircleCheck, error: CircleAlert };

// Inline feedback for forms and pages, tinted by status. role="alert" so screen readers announce errors as they appear.
// `onDismiss` adds a close button on the right.
export function Alert({ className, variant, children, onDismiss, ...props }: React.ComponentProps<"div"> & VariantProps<typeof alertVariants> & { onDismiss?: () => void }) {
  const Icon = icons[variant ?? "info"];
  return (
    <div role={variant === "error" ? "alert" : "status"} data-slot="alert" className={cn(alertVariants({ variant, className }))} {...props}>
      <Icon aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
      {onDismiss ? <button type="button" onClick={onDismiss} aria-label="Dismiss" className="shrink-0 cursor-pointer rounded-sm opacity-70 hover:opacity-100"><X aria-hidden /></button> : null}
    </div>
  );
}
