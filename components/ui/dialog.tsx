"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Close, Info } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/** Inset Frame dialog: title on the tray, content on one panel, actions on the tray below. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  footer,
  size = "md",
  className,
  locked,
  bare,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  /** Only the close button (or the footer's own buttons) closes it: no outside click, no Escape. For forms that would lose edits. */
  locked?: boolean;
  /** No panel around the content: it brings its own cards, which sit straight on the dialog's tray. */
  bare?: boolean;
  children: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} disablePointerDismissal={locked} onOpenChange={(next, details) => (locked && !next && details.reason === "escape-key" ? undefined : onOpenChange(next))}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/30 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 dark:bg-black/60" />
        <DialogPrimitive.Popup
          className={cn(
            "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-frame bg-tray p-1 text-foreground shadow-2xl outline-none transition-[scale,opacity] duration-150 ease-(--ease-smooth-out) data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-starting-style:scale-[0.97] data-starting-style:opacity-0",
            { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-3xl", xl: "max-w-5xl" }[size],
            className,
          )}
        >
          <div className="flex items-start gap-3 py-2 pr-1 pl-3">
            <div className="grid min-w-0 flex-1 gap-0.5 pt-1">
              <DialogPrimitive.Title className="text-base font-medium break-words">{title}</DialogPrimitive.Title>
              {description ? <DialogPrimitive.Description className="text-base text-muted-foreground">{description}</DialogPrimitive.Description> : null}
            </div>
            <DialogPrimitive.Close render={<Button variant="ghost" size="icon" aria-label="Close" />}>
              <Close />
            </DialogPrimitive.Close>
          </div>
          {bare ? <div className="min-h-0">{children}</div> : <SmoothBody>{children}</SmoothBody>}
          {footer ? <div className="flex flex-wrap items-center justify-end gap-2 px-2 pt-2 pb-1">{footer}</div> : null}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/**
 * The dialog's panel follows its content's height with a short ease instead of jumping (switching sections, tabs, showing more).
 * Capped by the dialog's max height like before, then it scrolls.
 */
function SmoothBody({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="min-h-0 overflow-y-auto rounded-panel bg-panel shadow-panel transition-[height] duration-250 ease-(--ease-smooth-out) motion-reduce:transition-none" style={{ height }}>
      <div ref={inner} className="p-4">
        {children}
      </div>
    </div>
  );
}

/** "Are you sure?" with one destructive or primary action. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  action,
  destructive,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  action: string;
  destructive?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={title}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            size="sm"
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            {action}
          </Button>
        </>
      }
    >
      {/* reui c-dialog-7: tone badge beside the message, inside the panel. */}
      <div className="flex items-start gap-3">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full [&_svg]:size-[18px]", destructive ? "bg-destructive/10 text-destructive" : "bg-info/10 text-info")}>
          {destructive ? <Alert /> : <Info />}
        </span>
        <p className="pt-1.5 text-base text-muted-foreground">{description}</p>
      </div>
    </Dialog>
  );
}
