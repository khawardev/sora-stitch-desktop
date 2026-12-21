import Link from "next/link";
import { PageBody, PageHeader } from "@/components/page-header";
import { PatternList } from "@/components/patterns/pattern-list";
import { Button } from "@/components/ui/button";
import { listPatterns } from "@/lib/saved-patterns";
import { requireSession } from "@/lib/session";

export const metadata = { title: "My patterns" };

export default async function PatternsPage() {
  const { user } = await requireSession("/patterns");
  const patterns = await listPatterns({ id: user.id, plan: user.plan });
  return (
      <>
            <PageHeader title="My patterns" description="Charts saved on this computer. Open one to keep editing."><Button asChild><Link href="/studio">New pattern</Link></Button></PageHeader>
      <PageBody>
            <PatternList initial={patterns.map(p => ({ ...p, updatedAt: p.updatedAt.toISOString() }))} />
      </PageBody>
      </>
  );
}
