import { PageBody, PageHeader } from "@/components/page-header";
import { BrandingForm, DownloadsForm, KeysForm, ProfileForm } from "@/components/settings/settings-forms";
import { readSettings } from "@/lib/local-account";
import { requireSession } from "@/lib/session";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [{ user }, settings] = await Promise.all([requireSession("/settings"), readSettings()]);
  return (
      <>
            <PageHeader title="Settings" description="Your profile, shop branding, AI keys and downloads folder." />
      <PageBody>
            <ProfileForm name={user.name} />
            <BrandingForm shopName={user.shopName ?? ""} shopUrl={user.shopUrl ?? ""} />
            <KeysForm hasOpenai={Boolean(settings.openaiKey || process.env.OPENAI_API_KEY)} hasGemini={Boolean(settings.geminiKey || process.env.GEMINI_API_KEY)} hasUpdates={Boolean(settings.githubToken)} />
            <DownloadsForm />
      </PageBody>
      </>
  );
}
