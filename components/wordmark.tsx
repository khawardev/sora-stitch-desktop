import Image from "next/image";
import { cn } from "@/lib/utils";

// The SoraStitch flower mark (public/logo.svg). An <img> keeps its SVG ids from clashing when several logos render.
export function LogoMark({ size = 24 }: { size?: number }) {
  return <Image src="/logo.svg" alt="" width={size} height={size} unoptimized priority className="shrink-0" />;
}

// Mark + name in expanded TikTok Sans, used wherever the brand appears.
export function Wordmark({ size = "default", className }: { size?: "default" | "lg"; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-bold tracking-tight", size === "lg" ? "text-2xl" : "text-lg", className)}>
      <LogoMark size={size === "lg" ? 32 : 26} />
      SoraStitch
    </span>
  );
}
