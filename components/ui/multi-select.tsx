"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type MultiSelectGroup = { label: string; options: readonly string[] };

// A dropdown that picks several options from grouped lists, with search. The trigger summarises the choice; at least
// one option always stays selected.
export function MultiSelect({ groups, value, onChange, disabled, placeholder = "Choose…", searchPlaceholder = "Search…", "aria-label": ariaLabel }: {
  groups: MultiSelectGroup[]; value: string[]; onChange: (value: string[]) => void; disabled?: boolean; placeholder?: string; searchPlaceholder?: string; "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [open]);
  function toggle(option: string) {
    if (value.includes(option)) { if (value.length > 1) onChange(value.filter(v => v !== option)); }
    else onChange([...value, option]);
  }
  const needle = query.trim().toLowerCase();
  // An option listed in several groups (e.g. a favourite and its month) appears once, under its first group.
  const seen = new Set<string>();
  const visible = groups.map(g => ({ label: g.label, options: g.options.filter(o => !seen.has(o) && (seen.add(o), !needle || o.toLowerCase().includes(needle))) })).filter(g => g.options.length);
  const summary = value.length === 0 ? placeholder : value.length <= 2 ? value.join(", ") : `${value.slice(0, 2).join(", ")} +${value.length - 2}`;
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={() => setOpen(o => !o)}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-left text-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <span className="min-w-0 truncate">{summary}</span>
        <ChevronDown size={16} className={cn("shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {value.length > 1 ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {value.map(v => (
            <span key={v} className="inline-flex items-center gap-1 rounded-full border border-input bg-accent px-2 py-0.5 text-base text-accent-foreground">
              {v}
              <button type="button" disabled={disabled} onClick={() => toggle(v)} aria-label={`Remove ${v}`} className="rounded-full hover:text-primary"><X size={13} /></button>
            </span>
          ))}
        </div>
      ) : null}
      {open ? (
        <div className="absolute left-0 right-0 top-11 z-40 flex max-h-80 flex-col overflow-hidden rounded-xl border border-input bg-background shadow-lg">
          <div className="flex items-center gap-2 border-b border-input px-3">
            <Search size={15} className="shrink-0 text-muted-foreground" />
            <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={searchPlaceholder} className="h-10 w-full bg-transparent text-base outline-none" />
          </div>
          <div id={listId} role="listbox" aria-multiselectable="true" className="overflow-y-auto py-1">
            {visible.length === 0 ? <p className="px-3 py-2 text-base text-muted-foreground">No matches.</p> : visible.map(group => (
              <div key={group.label} role="group" aria-label={group.label}>
                <p className="px-3 pb-1 pt-2 text-base font-medium uppercase tracking-wide text-muted-foreground">{group.label}</p>
                {group.options.map(option => {
                  const selected = value.includes(option);
                  return (
                    <button key={option} type="button" role="option" aria-selected={selected} onClick={() => toggle(option)} className={cn("flex w-full items-center gap-2 px-3 py-1.5 text-left text-base hover:bg-accent", selected && "font-medium text-primary")}>
                      <span className={cn("grid size-4 shrink-0 place-items-center rounded border border-input", selected && "border-primary bg-primary text-primary-foreground")}>{selected ? <Check size={12} /> : null}</span>
                      {option}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-input px-3 py-2 text-base">
            <span className="text-muted-foreground">{value.length} selected</span>
            <button type="button" className="font-medium text-primary" onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
