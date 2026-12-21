import Link from "next/link";
import { Container, Section } from "@/components/layout/container";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="bg-background">
      <Container size="sm">
        <Section className="min-h-dvh items-center justify-center text-center">
          <p className="text-base font-medium text-primary">404</p>
          <h1 className="text-3xl font-medium">This page doesn’t exist</h1>
          <p className="text-base text-muted-foreground">The link may be old, or the page has moved.</p>
          <div className="flex gap-3">
            <Button asChild><Link href="/dashboard">Go to dashboard</Link></Button>
            <Button variant="outline" asChild><Link href="/">Home</Link></Button>
          </div>
        </Section>
      </Container>
    </main>
  );
}
