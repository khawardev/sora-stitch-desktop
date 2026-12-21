import { cn } from "@/lib/utils";

const TONES = { default: "bg-primary", warning: "bg-warning", danger: "bg-destructive" } as const;

export function Progress({ value, max = 100, label, tone = "default" }: { value: number; max?: number; label: string; tone?: keyof typeof TONES }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemax={max} className="h-1.5 overflow-hidden rounded-full bg-tray">
      <div className={cn("h-full rounded-full transition-[width] duration-500", TONES[tone])} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
    </div>
  );
}
