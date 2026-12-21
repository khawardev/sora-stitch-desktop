"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

// A page's sub-pages (lib/navigation TOOLS[].tabs) live in ?tab=, so the sidebar and the page always agree and
// back/forward step between them, like Loop. The first value is the page's default and has no ?tab.
export function useTabParam<T extends string>(values: readonly T[]): [T, (value: T) => void] {
  const params = useSearchParams(), router = useRouter(), pathname = usePathname();
  const raw = params.get("tab") as T | null;
  const value = raw && values.includes(raw) ? raw : values[0];
  const set = (next: T) => {
    const q = new URLSearchParams(params);
    if (next === values[0]) q.delete("tab"); else q.set("tab", next);
    router.push(q.size ? `${pathname}?${q}` : pathname, { scroll: false });
  };
  return [value, set];
}
