import { PageBody, PageHeader } from "@/components/page-header";
import { UpdatesView } from "@/components/updates-view";

export const metadata = { title: "Updates" };

export default function UpdatesPage() {
  return (
    <>
      <PageHeader title="Updates" description="New versions of SoraStitch and what changed." />
      <PageBody><UpdatesView /></PageBody>
    </>
  );
}
