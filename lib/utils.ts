import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)); }

/** A picked card or chip: a tinted fill instead of a heavy border (format, border style, layout, scheme…). */
export const choice = (on: boolean) => on ? "border-transparent bg-secondary" : "border-border hover:bg-accent";
