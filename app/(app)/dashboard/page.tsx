import Link from "next/link";
import { ArrowRight, Plus } from "@/components/ui/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Frame, FrameFooter, FrameHeader, FramePanel } from "@/components/ui/frame";
import { List, ListRow } from "@/components/ui/list";
import { PageBody, PageHeader } from "@/components/page-header";
import { TOOLS, type ToolGroup, type ToolId } from "@/lib/navigation";
import { listPatterns } from "@/lib/saved-patterns";
import { requireSession } from "@/lib/session";

export const metadata = { title: "Home" };
const GROUPS: ToolGroup[] = ["Create", "Sell"];
// The three starting points, first on Home.
const START: ToolId[] = ["editor", "ideas", "templates"];

// Loop's Home: page title, then Inset Frames (tray header, white panel of rows, footer line) in a 300px grid.
export default async function DashboardPage() {
  const { user } = await requireSession("/dashboard");
  const saved = (await listPatterns({ id: user.id, plan: user.plan })).length;
  const rows = (ids: ToolId[]) => (
    <List>
      {ids.map(id => {
        const tool = TOOLS.find(t => t.id === id)!;
        return <ListRow key={id} href={tool.href} leading={<tool.icon size={20} />} title={tool.label} sub={tool.description}
          trailing={tool.ai ? <Badge variant="count">AI</Badge> : null} />;
      })}
    </List>
  );
  return (
    <>
      <PageHeader title={`Hi ${user.name.split(" ")[0]}`} description="Turn artwork into patterns, photos and listings.">
        <Button asChild><Link href="/studio"><Plus />New pattern</Link></Button>
      </PageHeader>
      <PageBody>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] items-start gap-3">
          <Frame>
            <FrameHeader title="Start something" />
            <FramePanel flush>{rows(START)}</FramePanel>
          </Frame>
          <Frame>
            <FrameHeader title="My patterns"><Button variant="ghost" size="sm" asChild><Link href="/patterns">Open<ArrowRight /></Link></Button></FrameHeader>
            <FramePanel>
              <p className="text-2xl font-semibold tracking-[-0.02em] tabular-nums">{saved}</p>
              <p className="text-muted-foreground">{saved === 1 ? "pattern" : "patterns"} saved on this computer</p>
            </FramePanel>
          </Frame>
          {GROUPS.map(group => {
            const ids = TOOLS.filter(t => t.group === group && !START.includes(t.id)).map(t => t.id);
            return (
              <Frame key={group}>
                <FrameHeader title={group} />
                <FramePanel flush>{rows(ids)}</FramePanel>
                <FrameFooter><span>{ids.length} tools</span></FrameFooter>
              </Frame>
            );
          })}
        </div>
      </PageBody>
    </>
  );
}
