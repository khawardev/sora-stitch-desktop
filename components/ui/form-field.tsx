import * as React from "react";
import { cn } from "@/lib/utils";

// Label + control + hint/error, wired for accessibility: the control gets the id, and aria-describedby points at
// the hint or error so screen readers read it with the field.
export function Field({ id, label, hint, error, className, children }: { id: string; label: React.ReactNode; hint?: React.ReactNode; error?: string; className?: string; children: React.ReactElement<React.ComponentProps<"input">> }) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div data-slot="field" className={cn("flex flex-col gap-2", className)}>
      <label htmlFor={id} className="text-base font-medium">{label}</label>
      {React.cloneElement(children, { id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {error ? <p id={`${id}-error`} className="text-base text-destructive">{error}</p> : hint ? <p id={`${id}-hint`} className="text-base text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
