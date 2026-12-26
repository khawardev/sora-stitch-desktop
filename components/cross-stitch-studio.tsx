"use client";
import { BundlePatternStudio } from "@/components/bundle-pattern-studio";
import { Studio } from "@/components/studio";
import { STUDIO_TABS, tabValues } from "@/lib/navigation";
import { useTabParam } from "@/lib/use-tab-param";

// Cross stitch pattern: one design in the full editor, several sold together (?tab=bundle), or a customer's own designs (?tab=custom).
export function CrossStitchStudio() {
  const [tab] = useTabParam<"single" | "bundle" | "custom">(tabValues(STUDIO_TABS));
  return tab === "single" ? <Studio /> : <BundlePatternStudio key={tab} custom={tab === "custom"} />;
}
