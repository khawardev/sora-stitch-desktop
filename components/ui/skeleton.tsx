import { cn } from "@/lib/utils";

// shadcn skeleton: a pulsing block that holds the shape of content still loading.
export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="skeleton" className={cn("animate-pulse rounded-control bg-accent", className)} {...props} />;
}
