"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";

import { cn } from "@/lib/utils";
import { useControllableState } from "@/hooks/use-controllable-state";

const CLICK_THRESHOLD = 3;
const DEAD_ZONE = 32;
const MAX_CURSOR_RANGE = 200;
const MAX_STRETCH = 8;

const HANDLE_BUFFER = 8;
const LABEL_OFFSET = 12 + 4;
const VALUE_OFFSET = 12 - 8;

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function decimalsForStep(step: number): number {
  const s = step.toString();
  const dot = s.indexOf(".");
  return dot === -1 ? 0 : s.length - dot - 1;
}

function roundValue(val: number, step: number): number {
  const raw = Math.round(val / step) * step;
  return parseFloat(raw.toFixed(decimalsForStep(step)));
}

function snapToDecile(rawValue: number, min: number, max: number): number {
  const normalized = (rawValue - min) / (max - min);
  const nearest = Math.round(normalized * 10) / 10;
  if (Math.abs(normalized - nearest) <= 0.03125) {
    return min + nearest * (max - min);
  }
  return rawValue;
}

export type ElasticSliderProps = {
  label?: string;
  value?: number;
  defaultValue?: number;
  onValueChange?: (value: number) => void;
  onChange?: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  formatValue?: (value: number) => string;
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
};

export function ElasticSlider({
  label = "",
  value: valueProp,
  defaultValue,
  onValueChange,
  onChange,
  min = 0,
  max = 1,
  step = 0.01,
  formatValue,
  className,
  disabled = false,
  "aria-label": ariaLabel,
}: ElasticSliderProps) {
  const handleValueChange = onValueChange ?? onChange;
  const [value = min, setValue] = useControllableState({
    prop: valueProp,
    defaultProp: defaultValue ?? min,
    onChange: handleValueChange,
  });

  const shouldReduceMotion = useReducedMotion();

  const wrapperRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const valueRef = useRef<HTMLSpanElement>(null);

  const [isInteracting, setIsInteracting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [keyboardFocusRing, setKeyboardFocusRing] = useState(false);

  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);
  const pendingPointerFocusRef = useRef(false);
  const isClickRef = useRef(true);
  const animRef = useRef<ReturnType<typeof animate> | null>(null);
  const wrapperRectRef = useRef<DOMRect | null>(null);
  const scaleRef = useRef(1);

  const percentage = ((value - min) / (max - min)) * 100;
  const isActive = (isInteracting || isHovered) && !disabled;
  const displayValue = formatValue
    ? formatValue(value)
    : value.toFixed(decimalsForStep(step));

  const fillPercent = useMotionValue(percentage);
  const fillWidth = useTransform(fillPercent, (pct) => `${pct}%`);
  const handleLeft = useTransform(
    fillPercent,
    (pct) => `max(4px, calc(${pct}% - 8px))`
  );

  const rubberStretch = useMotionValue(0);
  const rubberWidth = useTransform(
    rubberStretch,
    (s) => `calc(100% + ${Math.abs(s)}px)`
  );
  const rubberX = useTransform(rubberStretch, (s) => (s < 0 ? s : 0));

  useEffect(() => {
    if (!isInteracting && !animRef.current) {
      fillPercent.jump(percentage);
    }
  }, [percentage, isInteracting, fillPercent]);

  const positionToValue = useCallback(
    (clientX: number) => {
      const rect = wrapperRectRef.current;
      if (!rect) return min;
      const sceneX = (clientX - rect.left) / scaleRef.current;
      const nativeWidth = wrapperRef.current?.offsetWidth ?? rect.width;
      const percent = clamp(sceneX / nativeWidth, 0, 1);
      return clamp(min + percent * (max - min), min, max);
    },
    [min, max]
  );

  const percentFromValue = useCallback(
    (v: number) => ((v - min) / (max - min)) * 100,
    [min, max]
  );

  const animateFillTo = useCallback(
    (targetPercent: number) => {
      animRef.current?.stop();
      if (shouldReduceMotion) {
        fillPercent.jump(targetPercent);
        animRef.current = null;
        return;
      }
      animRef.current = animate(fillPercent, targetPercent, {
        type: "spring",
        stiffness: 300,
        damping: 25,
        mass: 0.8,
        onComplete: () => {
          animRef.current = null;
        },
      });
    },
    [fillPercent, shouldReduceMotion]
  );

  const computeRubberStretch = useCallback((clientX: number, sign: number) => {
    const rect = wrapperRectRef.current;
    if (!rect) return 0;
    const distancePast = sign < 0 ? rect.left - clientX : clientX - rect.right;
    const overflow = Math.max(0, distancePast - DEAD_ZONE);
    return sign * MAX_STRETCH * Math.sqrt(Math.min(overflow / MAX_CURSOR_RANGE, 1));
  }, []);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (disabled) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    pointerDownPos.current = { x: e.clientX, y: e.clientY };
    isClickRef.current = true;
    setIsInteracting(true);
    pendingPointerFocusRef.current = true;
    setKeyboardFocusRing(false);
    trackRef.current?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      pendingPointerFocusRef.current = false;
    });
    const wrapper = wrapperRef.current;
    if (wrapper) {
      const rect = wrapper.getBoundingClientRect();
      wrapperRectRef.current = rect;
      scaleRef.current = rect.width / wrapper.offsetWidth;
    }
  }, [disabled]);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (disabled || !isInteracting || !pointerDownPos.current) return;
      const dx = e.clientX - pointerDownPos.current.x;
      const dy = e.clientY - pointerDownPos.current.y;
      if (isClickRef.current && Math.hypot(dx, dy) > CLICK_THRESHOLD) {
        isClickRef.current = false;
        setIsDragging(true);
      }
      if (isClickRef.current) return;
      const rect = wrapperRectRef.current;
      if (rect && !shouldReduceMotion) {
        if (e.clientX < rect.left) {
          rubberStretch.jump(computeRubberStretch(e.clientX, -1));
        } else if (e.clientX > rect.right) {
          rubberStretch.jump(computeRubberStretch(e.clientX, 1));
        } else {
          rubberStretch.jump(0);
        }
      }
      const newValue = positionToValue(e.clientX);
      animRef.current?.stop();
      animRef.current = null;
      fillPercent.jump(percentFromValue(newValue));
      setValue(roundValue(newValue, step));
    },
    [
      disabled,
      isInteracting,
      positionToValue,
      percentFromValue,
      setValue,
      step,
      fillPercent,
      rubberStretch,
      computeRubberStretch,
      shouldReduceMotion,
    ]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (disabled || !isInteracting) return;
      if (isClickRef.current) {
        const rawValue = positionToValue(e.clientX);
        const discreteSteps = (max - min) / step;
        const snapped =
          discreteSteps <= 10
            ? clamp(min + Math.round((rawValue - min) / step) * step, min, max)
            : snapToDecile(rawValue, min, max);
        animateFillTo(percentFromValue(snapped));
        setValue(roundValue(snapped, step));
      }
      if (!shouldReduceMotion && rubberStretch.get() !== 0) {
        animate(rubberStretch, 0, { type: "spring", visualDuration: 0.35, bounce: 0.15 });
      }
      setIsInteracting(false);
      setIsDragging(false);
      pointerDownPos.current = null;
    },
    [
      disabled,
      isInteracting,
      positionToValue,
      percentFromValue,
      setValue,
      min,
      max,
      step,
      animateFillTo,
      rubberStretch,
      shouldReduceMotion,
    ]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (disabled) return;
      const arrowStep = e.shiftKey ? step * 10 : step;
      let next: number | null = null;
      switch (e.key) {
        case "ArrowRight":
        case "ArrowUp":
          next = value + arrowStep;
          break;
        case "ArrowLeft":
        case "ArrowDown":
          next = value - arrowStep;
          break;
        case "Home":
          next = min;
          break;
        case "End":
          next = max;
          break;
        default:
          return;
      }
      e.preventDefault();
      setKeyboardFocusRing(true);
      const snapped = roundValue(clamp(next, min, max), step);
      animateFillTo(percentFromValue(snapped));
      setValue(snapped);
    },
    [disabled, value, min, max, step, animateFillTo, percentFromValue, setValue]
  );

  const handleTrackFocus = useCallback(() => {
    if (!pendingPointerFocusRef.current && !disabled) setKeyboardFocusRing(true);
  }, [disabled]);
  const handleTrackBlur = useCallback(() => setKeyboardFocusRing(false), []);

  const [dodge, setDodge] = useState({ left: 38, right: 72 });

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const measure = () => {
      const trackWidth = wrapper.offsetWidth;
      if (trackWidth <= 0) return;
      const labelEl = labelRef.current;
      const valueEl = valueRef.current;
      const left = labelEl
        ? ((LABEL_OFFSET + labelEl.offsetWidth + HANDLE_BUFFER) / trackWidth) * 100
        : 38;
      const right = valueEl
        ? ((trackWidth - VALUE_OFFSET - valueEl.offsetWidth - HANDLE_BUFFER) / trackWidth) * 100
        : 72;
      setDodge((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrapper);
    if (labelRef.current) observer.observe(labelRef.current);
    if (valueRef.current) observer.observe(valueRef.current);
    return () => observer.disconnect();
  }, [label, displayValue]);

  const valueDodge = percentage < dodge.left || percentage > dodge.right;
  const handleOpacity = !isActive ? 0 : valueDodge ? 0.1 : isDragging ? 0.8 : 0.5;

  const discreteSteps = (max - min) / step;
  const hashMarkCount = discreteSteps <= 10 ? discreteSteps - 1 : 9;
  const hashMarkPct = (i: number) =>
    discreteSteps <= 10 ? (((i + 1) * step) / (max - min)) * 100 : (i + 1) * 10;

  return (
    <div
      ref={wrapperRef}
      data-slot="elastic-slider"
      className={cn(
        "relative h-10 w-full select-none",
        disabled && "opacity-50 pointer-events-none cursor-not-allowed",
        className
      )}
    >
      <motion.div
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        data-slot="elastic-slider-track"
        data-active={isActive}
        data-focus-visible={keyboardFocusRing}
        aria-label={ariaLabel ?? label}
        aria-orientation="horizontal"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={displayValue}
        className={cn(
          "group/elastic-slider absolute inset-0 cursor-pointer touch-none overflow-hidden rounded-[12px] bg-input/40 outline-none select-none border border-border",
          "data-[focus-visible=true]:ring-2 data-[focus-visible=true]:ring-ring/50 data-[focus-visible=true]:ring-offset-1 data-[focus-visible=true]:ring-offset-background"
        )}
        style={{ width: rubberWidth, x: rubberX }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onFocus={handleTrackFocus}
        onBlur={handleTrackBlur}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          {Array.from({ length: hashMarkCount }, (_, i) => (
            <div
              key={i}
              className="absolute top-1/2 h-2 w-px -translate-x-1/2 -translate-y-1/2 rounded-full bg-transparent transition-colors duration-200 group-data-[active=true]/elastic-slider:bg-muted-foreground/30"
              style={{ left: `${hashMarkPct(i)}%` }}
            />
          ))}
        </div>

        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 bg-primary/20 transition-colors group-data-[active=true]/elastic-slider:bg-primary/30"
          style={{ width: fillWidth }}
        />

        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 h-5 w-1 rounded-full bg-foreground"
          style={{ left: handleLeft, y: "-50%" }}
          animate={{
            opacity: handleOpacity,
            scaleX: isActive ? 1 : 0.25,
            scaleY: isActive && valueDodge ? 0.75 : 1,
          }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : {
                  scaleX: { type: "spring", visualDuration: 0.25, bounce: 0.15 },
                  scaleY: { type: "spring", visualDuration: 0.2, bounce: 0.1 },
                  opacity: { duration: 0.15 },
                }
          }
        />

        {label && (
          <span
            ref={labelRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 inline-flex -translate-y-1/2 items-center text-base font-medium text-foreground transition-colors"
          >
            {label}
          </span>
        )}

        <span
          ref={valueRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-base font-medium text-muted-foreground transition-colors group-data-[active=true]/elastic-slider:text-foreground"
        >
          {displayValue}
        </span>
      </motion.div>
    </div>
  );
}

export type SliderProps = {
  value?: number[];
  defaultValue?: number[];
  onValueChange?: (value: number[]) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  label?: string;
  disabled?: boolean;
  formatValue?: (v: number) => string;
};

export function Slider({
  value,
  defaultValue,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  className,
  label,
  disabled,
  formatValue,
}: SliderProps) {
  const scalar = value?.[0];
  const scalarDefault = defaultValue?.[0];
  return (
    <ElasticSlider
      value={scalar}
      defaultValue={scalarDefault}
      onValueChange={(v) => onValueChange?.([v])}
      min={min}
      max={max}
      step={step}
      className={className}
      label={label ?? ""}
      disabled={disabled}
      formatValue={formatValue}
    />
  );
}
