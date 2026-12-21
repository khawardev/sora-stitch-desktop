"use client";

import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { cva } from "class-variance-authority";
import { motion } from "motion/react";
import type * as React from "react";
import { cn } from "@/lib/utils";

function TooltipProvider({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    />
  );
}

function Tooltip({ ...props }: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return (
    <TooltipProvider>
      <TooltipPrimitive.Root data-slot="tooltip" {...props} />
    </TooltipProvider>
  );
}

function TooltipTrigger({ ...props }: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}

const tooltipVariants = cva(
  "z-50 mb-2 w-fit max-w-sm origin-(--radix-tooltip-content-transform-origin) select-none border bg-popover px-3 py-1.5 font-medium text-sm shadow-md backdrop-blur-sm dark:bg-accent",
  {
    variants: {
      variant: {
        default: "bg-popover text-foreground dark:bg-accent",
        success: "border-green-700 bg-green-600 text-white dark:bg-green-600",
        warning: "border-yellow-600 bg-yellow-500 text-black dark:bg-yellow-500",
        error: "border-red-700 bg-red-600 text-white dark:bg-red-600",
        info: "border-blue-700 bg-blue-600 text-white dark:bg-blue-600",
      },
      shape: {
        /** One short line. */
        pill: "rounded-full",
        /** A sentence or two that wraps: a rounded card with room between lines. */
        card: "max-w-64 rounded-xl px-3 py-2 text-pretty leading-5",
      },
    },
    defaultVariants: {
      variant: "default",
      shape: "pill",
    },
  },
);

const blurFadeVariants = {
  hidden: {
    opacity: 0,
    y: 4,
    filter: "blur(4px)",
    scale: 0.96,
  },
  visible: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    scale: 1,
  },
};

function TooltipContent({
  className,
  sideOffset = 6,
  variant,
  shape,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content> & {
  variant?: "default" | "success" | "warning" | "error" | "info";
  shape?: "pill" | "card";
}) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        asChild
        className={cn(tooltipVariants({ variant, shape }), className)}
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        {...props}
      >
        <motion.div
          animate="visible"
          exit="hidden"
          initial="hidden"
          transition={{
            duration: 0.2,
            ease: "easeOut",
          }}
          variants={blurFadeVariants}
        >
          {children}
        </motion.div>
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
