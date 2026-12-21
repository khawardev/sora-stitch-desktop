"use client";
import { choice } from "@/lib/utils";
import { useEffect, useRef } from "react";
import { Shuffle } from "@/components/ui/icons";
import Image from "next/image";
import { Tick as Check, Trash as Trash2, Close as X } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { DESIGN_DIRECTIONS, type CustomStyle, type DesignDirection, type StyleId } from "@/lib/design-inspiration";

// Each preview is a signature subject rendered through that style's own prompt (scripts/generate-style-previews.ts),
// so people can see what makes each style different before spending a generation on it.
// Served as-is (they are small PNGs): the image optimizer caches by URL, which would keep showing an old preview after
// the files are regenerated.
const preview = (id: DesignDirection) => `/styles/${id}.png`;
const GROUPS = [
  { label: "Bestseller collections", items: DESIGN_DIRECTIONS.filter(d => "collection" in d) },
  { label: "Shop categories", items: DESIGN_DIRECTIONS.filter(d => "shop" in d && !("collection" in d)) },
  { label: "Mini collections", items: DESIGN_DIRECTIONS.filter(d => !("shop" in d) && !("collection" in d) && d.id !== "mixed") },
];

type StyleOption = { id: StyleId; label: string; image: string };
const builtIn = (items: readonly { id: DesignDirection; label: string }[]): StyleOption[] => items.map(d => ({ id: d.id, label: d.label, image: preview(d.id) }));

// Several styles can be chosen at once (each batch spreads its designs across them), or "Randomize" gives every design
// a random style. At least one style always stays selected.
export function StylePicker({ value, disabled, onChange, random = false, onRandomChange, customStyles = [], onDeleteCustom }: { value: StyleId[]; disabled?: boolean; onChange: (value: StyleId[]) => void; random?: boolean; onRandomChange?: (random: boolean) => void; customStyles?: CustomStyle[]; onDeleteCustom?: (id: StyleId) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const yours: StyleOption[] = customStyles.map(s => ({ id: s.id, label: s.label, image: s.thumbnail }));
  const all = [...yours, ...builtIn(DESIGN_DIRECTIONS)];
  const chosen = value.map(id => all.find(d => d.id === id)).filter((d): d is StyleOption => !!d);
  const selected = chosen[0] ?? all.find(d => d.id === "mixed")!;
  const summary = random ? "Explore beyond preset styles" : chosen.length > 1 ? `${chosen.length} styles: ${chosen.slice(0, 2).map(d => d.label).join(", ")}${chosen.length > 2 ? "…" : ""}` : selected.label;
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    // Clicking the backdrop closes the dialog.
    const onClick = (e: MouseEvent) => { if (e.target === el) el.close(); };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, []);
  function toggle(id: StyleId) {
    if (value.includes(id)) { if (value.length > 1) onChange(value.filter(v => v !== id)); }
    else onChange([...value, id]);
    onRandomChange?.(false);
  }
  return (
    <div >
      <span className="mb-2 block text-sm font-medium">Design style</span>
      <button type="button" className="flex w-full cursor-pointer items-center gap-3 rounded-control border border-input bg-card p-2 text-left transition-colors hover:border-primary hover:bg-muted disabled:opacity-60" disabled={disabled} onClick={() => dialog.current?.showModal()} aria-haspopup="dialog">
        <span className="grid size-16 shrink-0 overflow-hidden rounded-control bg-muted [&_img]:size-full [&_img]:object-contain">{random ? <Shuffle size={26} className="m-auto text-primary" /> : <Image src={selected.image} alt="" width={120} height={120} unoptimized />}</span>
        <span className="flex min-w-0 flex-col gap-0.5 [&_strong]:text-sm [&_strong]:font-semibold [&>span]:text-xs [&>span]:font-medium [&>span]:text-primary">
          <strong>{summary}</strong>
          <span>{random ? "Change styles" : "Choose one or more styles"}</span>
        </span>
      </button>
      {onRandomChange ? (
        <label className="mt-2 flex cursor-pointer items-center gap-2 text-base">
          <input type="checkbox" className="size-4 accent-primary" checked={random} disabled={disabled} onChange={e => onRandomChange(e.target.checked)} />
          <Shuffle size={15} className="text-primary" /> Let each idea choose its style
        </label>
      ) : null}
      <dialog ref={dialog} className="fixed inset-0 m-auto h-fit max-h-[calc(100svh-48px)] w-[min(980px,calc(100vw-32px))] flex-col overflow-hidden rounded-frame bg-card p-0 text-foreground shadow-lift backdrop:bg-black/45 open:flex" aria-labelledby="style-dialog-title">
        <div className="flex justify-between gap-4 border-b px-4 pt-5 pb-4 sm:px-6 [&_h2]:mb-1 [&_h2]:text-xl [&_h2]:font-semibold [&_p]:max-w-[60ch] [&_p]:text-sm [&_p]:text-muted-foreground">
          <div>
            <h2 id="style-dialog-title">Choose design styles</h2>
            <p>Pick one or more: a batch spreads its designs across every style you pick. Each preview shows a typical design in that style. Your styles come from inspiration images you analysed.</p>
          </div>
          <button type="button" className="grid size-9 shrink-0 cursor-pointer place-items-center self-start rounded-full bg-muted" onClick={() => dialog.current?.close()} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto px-4 pt-2 pb-6 sm:px-6 [&_h3]:mt-4.5 [&_h3]:mb-2.5 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-muted-foreground">
          {[{ label: "", items: builtIn([DESIGN_DIRECTIONS[0]]) }, ...(yours.length ? [{ label: "Your styles", items: yours }] : []), ...GROUPS.map(g => ({ label: g.label, items: builtIn(g.items) }))].map(group => (
            <section key={group.label || "mixed"}>
              {group.label ? <h3>{group.label}</h3> : null}
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
                {group.items.map(d => (
                  <div key={d.id} className="relative flex">
                    <button type="button" className={`flex w-full cursor-pointer flex-col gap-2 rounded-panel border bg-card p-2 pb-2.5 text-left transition-[border-color,box-shadow,translate] hover:-translate-y-px hover:shadow-lift [&_strong]:px-0.5 [&_strong]:text-sm [&_strong]:leading-tight [&_strong]:font-semibold ${choice(!random && value.includes(d.id))}`} aria-pressed={!random && value.includes(d.id)} onClick={() => toggle(d.id)}>
                      <span className="relative aspect-square overflow-hidden rounded-control bg-muted [&_img]:size-full [&_img]:object-contain">
                        <Image src={d.image} alt={`${d.label} style example`} width={480} height={480} loading="lazy" unoptimized />
                        {!random && value.includes(d.id) ? <span className="absolute top-1.5 right-1.5 grid size-5.5 place-items-center rounded-full bg-primary text-primary-foreground"><Check size={14} /></span> : null}
                      </span>
                      <strong>{d.label}</strong>
                    </button>
                    {onDeleteCustom && d.id.startsWith("custom-") ? <Button type="button" variant="destructive-ghost" size="icon-sm" className="absolute left-3.5 top-3.5 bg-background shadow-sm" aria-label={`Delete ${d.label} style`} title="Delete this style" onClick={() => onDeleteCustom(d.id)}><Trash2 /></Button> : null}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border px-6 py-3">
          <span className="text-base text-muted-foreground">{random ? "Randomize is on: picking a style turns it off." : `${chosen.length} selected`}</span>
          <Button type="button" onClick={() => dialog.current?.close()}>Done</Button>
        </div>
      </dialog>
    </div>
  );
}
