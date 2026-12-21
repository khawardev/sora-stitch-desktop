"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Container, Section } from "@/components/layout/container";
import { Alert } from "@/components/ui/status-alert";
import { Button } from "@/components/ui/button";

// Recoverable error screen for the signed-in app: retry the segment, or go back to the dashboard.
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <Container size="sm">
      <Section className="items-start">
        <h1 className="text-2xl font-medium">Something went wrong</h1>
        <Alert variant="error">This page couldn’t load. Your saved work is safe.{error.digest ? ` Reference: ${error.digest}` : ""}</Alert>
        <div className="flex gap-3">
          <Button onClick={reset}>Try again</Button>
          <Button variant="outline" asChild><Link href="/dashboard">Go to dashboard</Link></Button>
        </div>
      </Section>
    </Container>
  );
}
