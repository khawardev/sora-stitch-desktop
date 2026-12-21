import * as React from "react";
import { Frame as Tray, FrameFooter, FrameHeader, FramePanel } from "@/components/ui/frame";
import { cn } from "@/lib/utils";

// Inset Frame filled from props: title and actions on the tray, content on the panel, optional footer on the tray.
// `flush` drops the panel padding so lists run edge to edge. Built only from the primitives in ui/frame.
export function Frame({ id, title, description, actions, footer, padding, float, className, panelClassName, children }: {
  id?: string;
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  padding?: "default" | "sm" | "lg" | "flush";
  float?: boolean;
  className?: string;
  panelClassName?: string;
  children?: React.ReactNode;
}) {
  const flush = padding === "flush";
  return (
    <Tray id={id} float={float} className={className}>
      {title || actions ? (
        <FrameHeader title={description ? <span className="grid"><span>{title}</span><span className="font-normal text-muted-foreground">{description}</span></span> : title}>
          {actions}
        </FrameHeader>
      ) : null}
      <FramePanel flush={flush}>
        <div className={cn(!flush && "flex flex-col", padding === "sm" ? "gap-3" : padding === "lg" ? "gap-5 p-2" : !flush && "gap-4", panelClassName)}>{children}</div>
      </FramePanel>
      {footer ? <FrameFooter>{footer}</FrameFooter> : null}
    </Tray>
  );
}

// A value or title with its description under it, inside a panel.
export function PanelHeading({ title, description, className }: { title: React.ReactNode; description?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      <h3 className="text-lg font-medium leading-tight">{title}</h3>
      {description ? <p className="text-base text-muted-foreground">{description}</p> : null}
    </div>
  );
}
