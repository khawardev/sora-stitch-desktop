"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { useStored } from "@/lib/use-stored";
import { useTheme } from "next-themes";
import { ImageModelMenu } from "@/components/image-model-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Monitor, Moon, NavAiPhotos, NavBundles, NavDownload, NavEditor, NavFiles, NavHome, NavInspiration, NavMockups, NavOwnIdea, NavPatterns, NavSettings, NavShop, NavSurprise, Plus, Refresh, Search, SidebarToggle, Sun, type Icon } from "@/components/ui/icons";
import { saveAccount } from "@/lib/account-client";
import { brand, builtInShop, DEFAULT_BRAND, setBrandSource, SHOPS } from "@/lib/brand";
import { TOOLS, type ToolGroup } from "@/lib/navigation";
import { useUpdates } from "@/lib/use-updates";
import { cn } from "@/lib/utils";

export type ShellUser = { name: string; shopName?: string | null; shopUrl?: string | null; shops?: string | null };

// Loop's layout: a sidebar on the grey tray (top row with the window controls, search, page rows, sections whose
// tools expand to their sub-pages, footer) and the page in one white panel inset 4px. ⌘S hides the sidebar.
const SIDEBAR_KEY = "sorastitch-sidebar", OPEN_KEY = "sorastitch-sidebar-open";
const GROUPS: ToolGroup[] = ["Create", "Sell"];
// Sub-page icons. Row icons are Hugeicons stroke, duotone on the current row.
const TAB_ICONS: Record<string, Icon> = { single: NavEditor, bundle: NavBundles, custom: NavFiles, generate: NavSurprise, own: NavOwnIdea, inspiration: NavInspiration, ai: NavAiPhotos, mockups: NavMockups, files: NavDownload };
const Glyph = ({ icon: I, on }: { icon: Icon; on?: boolean }) =>
  <I size={18} duotone={on} aria-hidden className={cn("flex-none", on ? "text-foreground" : "text-muted-foreground group-hover/row:text-foreground")} />;
const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function AppShell({ user, patterns, children }: { user: ShellUser; patterns: number; children: ReactNode }) {
  // Browser only: on the server this module global is shared by every request.
  if (typeof window !== "undefined") setBrandSource(() => ({ name: user.shopName, url: user.shopUrl }));
  const [sidebar, setSidebar] = useStored(SIDEBAR_KEY, "shown");
  const hidden = sidebar === "hidden";
  const toggle = () => setSidebar(hidden ? "shown" : "hidden");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key?.toLowerCase() === "s") { e.preventDefault(); toggle(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  // overflow-clip, not hidden: a focus or scrollIntoView can scroll a hidden box, shifting the whole app with no way back.
  return (
    <div className="flex h-dvh overflow-clip bg-app text-foreground select-none">
      <aside data-drag aria-label="Sidebar" aria-hidden={hidden}
        className={cn("flex w-[244px] flex-none flex-col overflow-hidden pr-2 pb-2 pl-2.5 transition-[width,padding,opacity] duration-200 ease-out", hidden && "pointer-events-none w-0 px-0 opacity-0")}>
        <div className="flex min-h-0 min-w-[226px] flex-1 flex-col">
          <TopRow onToggle={toggle} />
          <Sidebar user={user} patterns={patterns} />
        </div>
      </aside>
      {/* Shown while the sidebar is hidden: a slim title strip (window drag + traffic lights) with the toggle.
          Drag only while shown: Electron drag regions ignore opacity and pointer-events, so it would eat clicks on the page. */}
      <div data-drag={hidden ? "" : undefined} data-traffic className={cn("fixed inset-x-0 top-0 z-20 flex h-10 items-center pl-2 transition-opacity duration-200", hidden ? "opacity-100" : "pointer-events-none opacity-0")}>
        <NavButton label="Show sidebar (⌘S)" onClick={toggle}><SidebarToggle /></NavButton>
      </div>
      <main className={cn("relative m-1 ml-0 min-w-0 flex-1 overflow-y-auto rounded-panel bg-page shadow-panel select-text [scrollbar-gutter:stable]", hidden && "mt-10 ml-1")}>
        {children}
      </main>
    </div>
  );
}

function NavButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled}
      className="grid size-7 cursor-pointer place-items-center rounded-lg text-faint hover:bg-chip-hover hover:text-foreground active:bg-press disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent [&_svg]:size-4">
      {children}
    </button>
  );
}

// Window controls row, like Loop's: sidebar toggle, back, forward, reload (traffic lights sit to the left on the Mac).
function TopRow({ onToggle }: { onToggle: () => void }) {
  const router = useRouter();
  return (
    <div data-traffic className="flex h-11 flex-none items-center gap-0.5">
      <NavButton label="Hide sidebar (⌘S)" onClick={onToggle}><SidebarToggle /></NavButton>
      <NavButton label="Back (⌘[)" onClick={() => router.back()}><ChevronLeft /></NavButton>
      <NavButton label="Forward (⌘])" onClick={() => router.forward()}><ChevronRight /></NavButton>
      <NavButton label="Reload (⌘R)" onClick={() => router.refresh()}><Refresh /></NavButton>
    </div>
  );
}

const rowClass = (on: boolean) => cn(
  "group/row relative flex h-9 w-full flex-none cursor-pointer items-center gap-2.5 rounded-control px-2 text-left text-[15px] leading-5 font-semibold tracking-[-0.03em] text-muted-foreground hover:bg-chip-hover hover:text-foreground active:bg-press",
  on && "bg-chip-hover text-foreground",
);
const Count = ({ n }: { n: number }) => (n ? <span className="w-[22px] flex-none text-center text-xs text-muted-foreground tabular-nums">{n}</span> : null);

function Row({ href, icon: I, label, on, count }: { href: string; icon: Icon; label: string; on: boolean; count?: number }) {
  return (
    <Link href={href} className={rowClass(on)} aria-current={on ? "page" : undefined}>
      <Glyph icon={I} on={on} /><span className="min-w-0 flex-1 truncate">{label}</span><Count n={count ?? 0} />
    </Link>
  );
}

function Sidebar({ user, patterns }: { user: ShellUser; patterns: number }) {
  const pathname = usePathname(), tab = useSearchParams().get("tab"), router = useRouter();
  const [query, setQuery] = useState("");
  // Expanded tools (those with sub-pages); the current tool always shows its sub-pages.
  const [openRaw, setOpenRaw] = useStored(OPEN_KEY, "[]");
  let open: string[] = [];
  try { open = JSON.parse(openRaw); } catch {}
  const flip = (id: string) => setOpenRaw(JSON.stringify(open.includes(id) ? open.filter(x => x !== id) : [...open, id]));
  const q = query.trim().toLowerCase();
  const matches = (text: string) => !q || text.toLowerCase().includes(q);
  const tools = TOOLS.filter(t => matches(t.label) || t.tabs?.some(s => matches(s.label)));
  function submit(e: FormEvent) {
    e.preventDefault();
    const t = tools[0];
    if (!t) return;
    const sub = q ? t.tabs?.find(s => matches(s.label) && s !== t.tabs?.[0]) : undefined;
    router.push(sub ? `${t.href}?tab=${sub.value}` : t.href);
    setQuery("");
  }
  return (
    <>
      <form onSubmit={submit} className="mt-1 mb-3">
        <label className="flex h-9 items-center gap-2 rounded-control bg-chip-hover px-2.5 text-muted-foreground [&>svg]:size-[15px]">
          <Search />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search tools" spellCheck={false} aria-label="Search tools"
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-faint" />
        </label>
      </form>
      <nav aria-label="App" className="scroll-hover -mr-2 -ml-2.5 flex min-h-0 flex-1 flex-col gap-[3px] overflow-y-auto py-px pr-2 pl-2.5">
        {!q && <>
          <Row href="/dashboard" icon={NavHome} label="Home" on={isActive(pathname, "/dashboard")} />
          <Row href="/patterns" icon={NavPatterns} label="My patterns" on={isActive(pathname, "/patterns")} count={patterns} />
          <Row href="/settings" icon={NavSettings} label="Settings" on={isActive(pathname, "/settings")} />
        </>}
        {GROUPS.map(group => {
          const list = tools.filter(t => t.group === group);
          if (!list.length) return null;
          return (
            <div key={group} className="flex flex-none flex-col gap-[3px]">
              <div className="px-2 pt-4 pb-1 text-xs font-medium tracking-[0.01em] text-faint">{group}</div>
              {list.map(t => {
                const here = isActive(pathname, t.href);
                if (!t.tabs) return <Row key={t.id} href={t.href} icon={t.icon} label={t.label} on={here} />;
                const expanded = here || open.includes(t.id) || Boolean(q);
                const current = here ? (t.tabs.find(s => s.value === tab) ?? t.tabs[0]).value : null;
                return (
                  <div key={t.id} className="flex flex-none flex-col">
                    <div className={rowClass(false)}>
                      <Link href={t.href} className="flex min-w-0 flex-1 items-center gap-2.5"><Glyph icon={t.icon} on={here} /><span className="truncate">{t.label}</span></Link>
                      <button type="button" aria-label={`${expanded ? "Hide" : "Show"} ${t.label} pages`} aria-expanded={expanded} onClick={() => flip(t.id)}
                        className="grid size-[22px] flex-none cursor-pointer place-items-center rounded-md hover:text-foreground [&>svg]:size-3.5">
                        <ChevronDown className={cn("transition-transform duration-200", !expanded && "-rotate-90")} />
                      </button>
                    </div>
                    {/* Always drawn so opening and closing can animate (grid rows 0fr → 1fr), like Loop. */}
                    <div className={cn("grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out", expanded ? "mt-[3px] grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
                      <div className="flex min-h-0 flex-col gap-[3px] overflow-hidden">
                        {t.tabs.filter(s => matches(s.label) || matches(t.label)).map((s, i) => {
                          const on = current === s.value;
                          return (
                            <Link key={s.value} href={i === 0 ? t.href : `${t.href}?tab=${s.value}`} tabIndex={expanded ? undefined : -1}
                              aria-current={on ? "page" : undefined} className={cn(rowClass(on), "pl-[30px]")}>
                              <Glyph icon={TAB_ICONS[s.value] ?? NavMockups} on={on} /><span className="truncate">{s.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
        {q && !tools.length && <div className="flex h-9 items-center px-2 text-muted-foreground">No matches</div>}
      </nav>
      {/* Same row text as the nav above (card-title style); the top border sets it apart from the nav list. */}
      <div className="-mr-2 -ml-2.5 flex flex-col gap-1 border-t border-border pt-2 pr-2 pl-2.5">
        <div className="flex flex-col gap-1 [&>button]:w-full [&>button]:justify-start [&>button]:text-[15px] [&>button]:font-semibold [&>button]:tracking-[-0.03em]">
          <ShopSwitcher user={user} />
          <ImageModelMenu />
        </div>
        <div className="flex items-center justify-between gap-1"><UpdatesPill /><ThemeSwitch /></div>
      </div>
    </>
  );
}

// Footer pill like "Loop updates": opens the Updates page; a blue dot when a new version is out.
function UpdatesPill() {
  const pathname = usePathname(), upd = useUpdates();
  const dot = upd?.state === "available" || upd?.state === "downloading";
  const on = isActive(pathname, "/updates");
  return (
    <Link href="/updates" title={dot ? `SoraStitch ${upd?.latest?.version} is available` : "Updates & what’s new"}
      className={cn("inline-flex h-[30px] items-center gap-1.5 rounded-full pr-2.5 pl-1 text-xs font-medium whitespace-nowrap text-muted-foreground hover:bg-press hover:text-foreground", on && "bg-press text-foreground")}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" className="size-5" />SoraStitch updates{dot ? <span className="size-[7px] flex-none rounded-full bg-info" /> : null}
    </Link>
  );
}

// Loop's segmented theme switch: system · light · dark. Also tells Electron, so menus and dialogs match.
const noop = () => () => {};
function ThemeSwitch() {
  const { theme = "system", setTheme } = useTheme();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const current = mounted ? theme : "system";
  const pick = (mode: string) => { setTheme(mode); (window as { sora?: { setTheme?: (m: string) => void } }).sora?.setTheme?.(mode); };
  useEffect(() => { if (mounted) (window as { sora?: { setTheme?: (m: string) => void } }).sora?.setTheme?.(theme); }, [mounted, theme]);
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex gap-px rounded-full border border-border bg-panel p-0.5">
      {([["system", Monitor], ["light", Sun], ["dark", Moon]] as const).map(([mode, I]) => (
        <button key={mode} type="button" role="radio" aria-checked={current === mode} aria-label={`${mode[0].toUpperCase()}${mode.slice(1)} theme`} onClick={() => pick(mode)}
          className={cn("grid size-[22px] cursor-pointer place-items-center rounded-full text-faint hover:bg-panel-hover hover:text-foreground [&>svg]:size-3.5", current === mode && "text-foreground")}>
          <I />
        </button>
      ))}
    </div>
  );
}

type Shop = { name: string; url: string };
function savedShops(user: ShellUser): Shop[] {
  let list: Shop[] = [];
  try { const parsed = JSON.parse(user.shops || "[]"); if (Array.isArray(parsed)) list = parsed.filter(s => typeof s?.name === "string"); } catch {}
  // A shop set before the switcher existed (Settings → Branding) still shows up.
  if (user.shopName && !list.some(s => s.name === user.shopName)) list.push({ name: user.shopName, url: user.shopUrl ?? "" });
  return list.filter(s => !builtInShop(s.name));
}

// Active shop for PDF / graphic branding: pick a saved shop or add a new one.
function ShopSwitcher({ user }: { user: ShellUser }) {
  const router = useRouter();
  const [open, setOpen] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState("");
  const shops = savedShops(user);
  const active = brand({ shopName: user.shopName || DEFAULT_BRAND.name }).name;
  async function save(fields: { shopName: string; shopUrl: string; shops?: string }) {
    setPending(true); setError("");
    try {
      const { error } = await saveAccount(fields);
      if (error) return setError(error.message || "That didn’t work. Please try again.");
      setOpen(false); router.refresh();
    } catch { setError("Can’t reach the app’s server. Restart the app and try again."); }
    finally { setPending(false); }
  }
  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name") ?? "").trim(), url = String(data.get("url") ?? "").trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");
    if (!name) return;
    const next = [...shops.filter(s => s.name !== name), { name, url }];
    save({ shopName: name, shopUrl: url, shops: JSON.stringify(next) });
  }
  // SoraStitch is saved as no shop at all, like a blank Settings → Branding form.
  const pick = (shop: Shop) => save(shop === DEFAULT_BRAND ? { shopName: "", shopUrl: "" } : { shopName: shop.name, shopUrl: shop.url });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="nav" className="w-full" aria-label={`Shop: ${active}`} />}>
        <NavShop /><span className="min-w-0 flex-1 truncate text-left">{active}</span><ChevronDown />
      </PopoverTrigger>
      <PopoverContent align="start" side="top">
        <div className="grid gap-0.5">
          {[...SHOPS, ...shops].map(shop => {
            const current = shop.name === active;
            return (
              <Button key={shop.name} variant="ghost" className="h-auto justify-start py-1.5" disabled={pending} onClick={() => pick(shop)} aria-pressed={current}>
                <span className="grid min-w-0 flex-1 text-left">
                  <span className="truncate font-medium text-foreground">{shop.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{shop.url || "No link"}</span>
                </span>
                {current ? <Check /> : null}
              </Button>
            );
          })}
        </div>
        <form onSubmit={add} className="grid gap-2 border-t pt-2.5">
          <Input name="name" placeholder="Shop name" maxLength={60} required aria-label="Shop name" />
          <Input name="url" placeholder="yourshop.etsy.com" maxLength={120} aria-label="Shop link" />
          <Button type="submit" size="sm" disabled={pending}><Plus />Add shop</Button>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </form>
      </PopoverContent>
    </Popover>
  );
}
