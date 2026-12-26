"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Spinner as Loader2 } from "@/components/ui/icons";
import { saveAccount } from "@/lib/account-client";
import { DEFAULT_BRAND } from "@/lib/brand";
import { Alert } from "@/components/ui/status-alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/form-field";
import { Frame } from "@/components/ui/frame-card";
import { Input } from "@/components/ui/input";

type Status = { kind: "success" | "error"; message: string } | null;
function useAction() {
  const [pending, setPending] = useState(false), [status, setStatus] = useState<Status>(null);
  async function run(action: () => Promise<{ error?: { message?: string } | null }>, success: string) {
    setPending(true); setStatus(null);
    try {
      const { error } = await action();
      setStatus(error ? { kind: "error", message: error.message || "That didn’t work. Please try again." } : { kind: "success", message: success });
      return !error;
    } catch { setStatus({ kind: "error", message: "Can’t reach the app’s server. Restart the app and try again." }); return false; }
    finally { setPending(false); }
  }
  return { pending, status, run };
}
const StatusAlert = ({ status }: { status: Status }) => (status ? <Alert variant={status.kind}>{status.message}</Alert> : null);
const Spinner = ({ show }: { show: boolean }) => (show ? <Loader2 className="animate-spin" aria-hidden /> : null);
// The panel's main action sits at the right of its form.
const Actions = ({ children }: { children: React.ReactNode }) => <div className="flex justify-end gap-2">{children}</div>;

export function ProfileForm({ name }: { name: string }) {
  const router = useRouter(), { pending, status, run } = useAction();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next = String(new FormData(e.currentTarget).get("name") ?? "").trim();
    if (next && await run(() => saveAccount({ name: next }), "Profile saved.")) router.refresh();
  }
  return (
    <Frame title="Profile">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <StatusAlert status={status} />
        <Field id="name" label="Name"><Input name="name" defaultValue={name} autoComplete="name" required /></Field>
        <Actions><Button type="submit" disabled={pending}><Spinner show={pending} />Save profile</Button></Actions>
      </form>
    </Frame>
  );
}

// Shop name and link on every PDF, listing graphic and video; blank = SoraStitch.
export function BrandingForm({ shopName, shopUrl }: { shopName: string; shopUrl: string }) {
  const router = useRouter(), { pending, status, run } = useAction();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget), field = (k: string) => String(data.get(k) ?? "").trim();
    if (await run(() => saveAccount({ shopName: field("shopName"), shopUrl: field("shopUrl").replace(/^https?:\/\//i, "").replace(/\/$/, "") }), "Branding saved. New PDFs and graphics use it.")) router.refresh();
  }
  return (
    <Frame title="Branding" footer={<span>Leave blank to use {DEFAULT_BRAND.name} and {DEFAULT_BRAND.url}.</span>}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <StatusAlert status={status} />
        <Field id="shopName" label="Shop name" hint="On PDF covers, footers, listing graphics and videos."><Input id="shopName" name="shopName" defaultValue={shopName} placeholder={DEFAULT_BRAND.name} maxLength={60} /></Field>
        <Field id="shopUrl" label="Shop link" hint="In the copyright footer of every PDF page."><Input id="shopUrl" name="shopUrl" defaultValue={shopUrl} placeholder={DEFAULT_BRAND.url} maxLength={120} /></Field>
        <Actions><Button type="submit" disabled={pending}><Spinner show={pending} />Save branding</Button></Actions>
      </form>
    </Frame>
  );
}

// The person's own AI keys, kept on this computer; every AI tool uses them. Blank fields keep the saved key.
export function KeysForm({ hasOpenai, hasGemini, hasUpdates }: { hasOpenai: boolean; hasGemini: boolean; hasUpdates: boolean }) {
  const router = useRouter(), { pending, status, run } = useAction();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, data = new FormData(form), fields: Record<string, string> = {};
    for (const k of ["openaiKey", "geminiKey", "githubToken"]) { const v = String(data.get(k) ?? "").trim(); if (v) fields[k] = v; }
    if (Object.keys(fields).length && await run(() => saveAccount(fields), "Keys saved. AI tools use them now.")) { form.reset(); router.refresh(); }
  }
  return (
    <Frame title="AI keys" footer={<span>Stored only on this computer.</span>}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <StatusAlert status={status} />
        <Field id="openaiKey" label="OpenAI API key" hint={hasOpenai ? "Saved. Enter a new one to replace it." : "Needed for artwork, ideas, SEO and listing photos."}><Input id="openaiKey" name="openaiKey" type="password" autoComplete="off" placeholder="sk-…" /></Field>
        <Field id="geminiKey" label="Gemini API key" hint={hasGemini ? "Saved. Enter a new one to replace it." : "Optional: used when OpenAI fails."}><Input id="geminiKey" name="geminiKey" type="password" autoComplete="off" /></Field>
        <Field id="githubToken" label="Updates token" hint={hasUpdates ? "Saved. Enter a new one to replace it." : "GitHub read-only token, so the app can download its updates."}><Input id="githubToken" name="githubToken" type="password" autoComplete="off" placeholder="github_pat_…" /></Field>
        <Actions><Button type="submit" disabled={pending}><Spinner show={pending} />Save keys</Button></Actions>
      </form>
    </Frame>
  );
}

type DownloadsBridge = { get: () => Promise<string>; choose: () => Promise<string>; open: () => Promise<string> };
const downloadsBridge = () => (window as { sora?: { downloads?: DownloadsBridge } }).sora?.downloads;

// Desktop app only: the one folder every download goes into.
export function DownloadsForm() {
  const [folder, setFolder] = useState<string | null>(null);
  useEffect(() => { void downloadsBridge()?.get().then(setFolder); }, []);
  if (folder === null) return null;
  return (
    <Frame title="Downloads" footer={<span>Every folder, PDF, image and video from the app is saved here, in a new folder for each day.</span>}>
      <div className="flex flex-col gap-4">
        <Field id="downloads-folder" label="Save downloads to"><Input id="downloads-folder" value={folder} readOnly title={folder} /></Field>
        <Actions>
          <Button variant="outline" onClick={() => void downloadsBridge()?.open()}>Show folder</Button>
          <Button onClick={() => void downloadsBridge()?.choose().then(setFolder)}>Change folder</Button>
        </Actions>
      </div>
    </Frame>
  );
}
