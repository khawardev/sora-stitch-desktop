"use client";

import { motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import * as React from "react";
import { cn } from "@/lib/utils";

export interface ElasticProgressProps {
  value: number;
  max: number | null;
  label: string;
  unit?: string;
  warningThreshold?: number;
  className?: string;
  displayValue?: string;
  /** Usage retains limit warnings; comparison bars can use a fixed tone. */
  tone?: "usage" | "neutral" | "primary";
  /** Supplying a change handler turns the progress track into a native slider. */
  onValueChange?: (value: number) => void;
  min?: number;
  step?: number;
}

const APPEARANCE = {
  destructive: {
    border: "border border-destructive/30",
    fill: "bg-destructive/20",
    label: "text-destructive",
    value: "text-destructive",
  },
  warning: {
    border: "border border-warning/35",
    fill: "bg-warning/20",
    label: "text-warning",
    value: "text-warning",
  },
  neutral: {
    border: "border-none",
    fill: "bg-foreground/10",
    label: "text-foreground",
    value: "text-foreground",
  },
  primary: {
    border: "border-none",
    fill: "bg-primary/20",
    label: "text-primary",
    value: "text-foreground",
  },
};

function getAppearance(overLimit: boolean, warning: boolean, tone: ElasticProgressProps["tone"]) {
  if (overLimit) return APPEARANCE.destructive;
  if (warning) return APPEARANCE.warning;
  if (tone === "neutral") return APPEARANCE.neutral;
  return APPEARANCE.primary;
}

export function ElasticProgress({
  value,
  max,
  label,
  unit,
  warningThreshold,
  className,
  displayValue,
  tone = "usage",
  onValueChange,
  min = 0,
  step = 1,
}: ElasticProgressProps) {
  const percentage = max !== null && max > min ? ((value - min) / (max - min)) * 100 : 0;
  const isOverLimit = tone === "usage" && max !== null && value >= max;
  const isWarning =
    tone === "usage" &&
    max !== null &&
    warningThreshold !== undefined &&
    percentage >= warningThreshold &&
    !isOverLimit;
  const appearance = getAppearance(isOverLimit, isWarning, tone);
  const interactive = onValueChange !== undefined && max !== null;
  const displayPercentage = React.useMemo(() => {
    if (percentage <= 100) return Math.max(0, percentage);
    const overflow = percentage - 100;
    return 100 + (overflow * 15) / (overflow + 40);
  }, [percentage]);
  const percentageSpring = useSpring(displayPercentage, { stiffness: 100, damping: 15 });
  const shouldReduceMotion = useReducedMotion();

  React.useEffect(() => {
    if (shouldReduceMotion) {
      percentageSpring.jump(displayPercentage);
    } else {
      percentageSpring.set(displayPercentage);
    }
  }, [displayPercentage, percentageSpring, shouldReduceMotion]);

  const width = useTransform(percentageSpring, (val) => `${val}%`);
  const finalDisplayValue =
    displayValue ??
    (max === null
      ? `${value.toLocaleString()}${unit ? ` ${unit}` : ""} (Unlimited)`
      : `${value.toLocaleString()}${unit ? ` ${unit}` : ""} / ${max.toLocaleString()}`);

  return (
    <div
      className={cn(
        "relative h-10 w-full select-none rounded-lg bg-input/40",
        interactive &&
          // Keyboard focus only, so a click or drag shows no ring.
          "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
        appearance.border,
        className,
      )}
    >
      <div className="absolute inset-0 overflow-hidden rounded-[inherit]" aria-hidden="true">
        <motion.div
          className={cn(
            "absolute inset-y-0 left-0 transition-colors duration-200 motion-reduce:transition-none",
            appearance.fill,
          )}
          style={{ width }}
        />
      </div>
      <div className="pointer-events-none absolute inset-0 flex items-center justify-between gap-3 px-3">
        <span className={cn("min-w-0 font-medium", appearance.label)}>{label}</span>
        <span className={cn("shrink-0 font-medium tabular-nums", appearance.value)}>
          {finalDisplayValue}
        </span>
      </div>
      {interactive ? (
        <input
          aria-label={label}
          aria-valuetext={finalDisplayValue}
          className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
          max={max}
          min={min}
          onChange={(event) => onValueChange(Number(event.currentTarget.value))}
          step={step}
          type="range"
          value={value}
        />
      ) : null}
    </div>
  );
}
