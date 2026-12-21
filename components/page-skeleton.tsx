import { Skeleton } from "@/components/ui/skeleton";

/** Stand-in for a page while its data or code loads: header, then a few cards. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="mx-auto grid w-full max-w-4xl gap-6 px-4 pt-8 pb-16 md:px-8 md:pt-10">
      <div className="grid gap-2">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-5 w-72 max-w-full" />
      </div>
      <Skeleton className="h-40 w-full rounded-panel" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="aspect-[4/5] w-full rounded-panel" />
        ))}
      </div>
    </div>
  );
}

/** Stand-in for the sidebar until the workspace has loaded. */
export function SidebarSkeleton() {
  return (
    <div aria-hidden className="hidden shrink-0 flex-col gap-3 p-2 md:flex md:w-52">
      <Skeleton className="h-9 w-full" />
      <div className="grid gap-2 pt-2">
        {Array.from({ length: 9 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
      <Skeleton className="mt-auto h-12 w-full" />
    </div>
  );
}
