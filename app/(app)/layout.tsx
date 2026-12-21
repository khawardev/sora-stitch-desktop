import { AppShell } from "@/components/app-shell";
import { listPatterns } from "@/lib/saved-patterns";
import { requireSession } from "@/lib/session";

// Loop's layout for every app page: sidebar on the grey tray, the page in one white panel inset 4px.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireSession();
  const patterns = (await listPatterns({ id: user.id, plan: user.plan })).length;
  return <AppShell user={{ name: user.name, shopName: user.shopName, shopUrl: user.shopUrl, shops: user.shops }} patterns={patterns}>{children}</AppShell>;
}
