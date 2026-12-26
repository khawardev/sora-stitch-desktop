"use client";
import { useState, useSyncExternalStore } from "react";
import { Check, Close as X, Copy, Download, Plus, Search, Spinner as LoaderCircle } from "@/components/ui/icons";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_SEO_KEYWORDS, SEO_KEYWORDS_KEY, mergeKeywords, normalizeKeyword, seoText, type SeoResult } from "@/lib/seo";
import { downloadBlob } from "@/lib/image";
import { brand, writesSeo } from "@/lib/brand";

// Keywords the user added; the built-in seed list always comes first.
export function loadSavedKeywords(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(SEO_KEYWORDS_KEY) || "[]");
    return Array.isArray(saved) ? mergeKeywords(saved.filter((k): k is string => typeof k === "string")) : [];
  } catch { return []; }
}
export function keywordLibrary(saved: string[]) { return mergeKeywords(DEFAULT_SEO_KEYWORDS, saved); }

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button variant="ghost" size="sm" aria-label={`Copy ${label}`} onClick={() => { void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}>
      {done ? <Check /> : <Copy />}{done ? "Copied" : "Copy"}
    </Button>
  );
}

function Field({ label, action, children }: { label: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-base font-medium text-muted-foreground"><span>{label}</span>{action}</div>
      {children}
    </div>
  );
}

// Listing SEO from the pattern PDF: title, description and 13 tags, with the keywords each result used.
// Whether the active shop (or a pattern's own shop) gets Etsy SEO. The server does not know the shop, so it renders "yes" first.
export const useWritesSeo = (settings?: { shopName?: string }) => useSyncExternalStore(noSubscription, () => writesSeo(brand(settings).name), () => true);
const noSubscription = () => () => {};

export function SeoPanel({ seo, stale, busy, disabled, filename, saved, onSavedChange, onGenerate, bare = false, intro = "Reads the pattern PDF and writes one title, a description and 13 tags. Added to the download as a text file." }: {
  seo: SeoResult | null; stale: boolean; busy: boolean; disabled: boolean; filename: string; intro?: string;
  saved: string[]; onSavedChange: (next: string[]) => void; onGenerate: () => void;
  /** Inside a frame titled "Etsy SEO": no own heading or top rule. */
  bare?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const library = keywordLibrary(saved);
  const used = new Set(seo?.keywordsUsed ?? []);
  const suggestions = (seo?.newKeywords ?? []).filter(k => !library.includes(normalizeKeyword(k)));
  function add(words: string[]) {
    const fresh = mergeKeywords(words).filter(k => !library.includes(k));
    if (fresh.length) onSavedChange(mergeKeywords(saved, fresh));
  }
  return (
    <section className={bare ? "flex flex-col gap-3" : "flex flex-col gap-3 border-t border-border pt-4"} aria-label="Etsy SEO">
      <div className={bare && !(seo && stale) ? "hidden" : "flex items-center justify-between gap-2"}>
        {bare ? <span /> : <h3 className="inline-flex items-center gap-2 text-base font-medium"><Search size={16} />Etsy SEO</h3>}
        {seo && stale ? <Badge variant="dashed">Designs changed</Badge> : null}
      </div>
      <p className="text-base text-muted-foreground">{intro}</p>
      <Button variant="outline" fullWidth disabled={disabled || busy} onClick={onGenerate}>
        {busy ? <LoaderCircle className="animate-spin" /> : <Search />}
        {busy ? "Writing SEO…" : seo ? "Regenerate SEO" : "Generate SEO"}
      </Button>
      {seo ? (
        <div className="flex flex-col gap-4">
          <Field label={`Title · ${seo.title.length}/140`} action={<CopyButton text={seo.title} label="title" />}>
            <p className="text-base font-medium">{seo.title}</p>
          </Field>
          <Field label="Description" action={<CopyButton text={seo.description} label="description" />}>
            <Textarea readOnly rows={8} value={seo.description} aria-label="Listing description" />
          </Field>
          <Field label={`Tags · ${seo.tags.length}/13`} action={<CopyButton text={seo.tags.join(", ")} label="tags" />}>
            <div className="flex flex-wrap gap-2">{seo.tags.map(tag => <Badge key={tag} title={`${tag.length} characters`}>{tag}</Badge>)}</div>
          </Field>
          <Field label={`Keywords used from your library · ${seo.keywordsUsed.length}`}>
            {seo.keywordsUsed.length ? <div className="flex flex-wrap gap-2">{seo.keywordsUsed.map(k => <Badge key={k} variant="secondary">{k}</Badge>)}</div> : <p className="text-base text-muted-foreground">None matched this design.</p>}
          </Field>
          {suggestions.length ? (
            <Field label="New keywords the model added" action={<Button variant="ghost" size="sm" onClick={() => add(suggestions)}><Plus />Save all</Button>}>
              <div className="flex flex-wrap gap-2">{suggestions.map(k => <button key={k} type="button" className={badgeVariants({ variant: "dashed" })} title="Save to your keyword library" onClick={() => add([k])}><Plus />{k}</button>)}</div>
            </Field>
          ) : null}
          <Button variant="outline" size="sm" fullWidth onClick={() => downloadBlob(new Blob([seoText(seo)], { type: "text/plain;charset=utf-8" }), filename)}>
            <Download /> Download SEO (.txt)
          </Button>
        </div>
      ) : null}
      <details className="group flex flex-col gap-3">
        <summary className="cursor-pointer text-base font-medium text-primary">Keyword library · {library.length}</summary>
        <div className="mt-3 flex flex-col gap-3">
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); add(draft.split(/[,\n]/)); setDraft(""); }}>
            <Input value={draft} maxLength={600} placeholder="Add keywords, comma separated" aria-label="Add keywords" onChange={e => setDraft(e.target.value)} />
            <Button type="submit" variant="outline" disabled={!draft.trim()}><Plus />Add</Button>
          </form>
          <div className="flex flex-wrap gap-2">
            {library.map(k => (
              <Badge key={k} variant={used.has(k) ? "secondary" : "outline"}>
                {k}
                {saved.includes(k) ? <button type="button" className="text-destructive" aria-label={`Remove ${k}`} onClick={() => onSavedChange(saved.filter(s => s !== k))}><X /></button> : null}
              </Badge>
            ))}
          </div>
          <p className="text-base text-muted-foreground">Every request sends the whole library; the model uses only the keywords that fit the design. Keywords you add are saved in this browser.</p>
        </div>
      </details>
    </section>
  );
}
