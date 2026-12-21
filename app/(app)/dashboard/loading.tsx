import { Container, Section } from "@/components/layout/container";

// Skeleton while the dashboard reads usage from the database.
export default function DashboardLoading() {
  return (
    <Container>
      <Section space="page" aria-busy="true" aria-label="Loading dashboard">
        <div className="h-9 w-72 animate-pulse rounded-lg bg-muted" />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="h-48 animate-pulse rounded-xl bg-muted" />
          <div className="h-48 animate-pulse rounded-xl bg-muted lg:col-span-2" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-36 animate-pulse rounded-xl bg-muted" />)}</div>
      </Section>
    </Container>
  );
}
