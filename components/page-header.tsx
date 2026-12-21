import type { ReactNode } from "react";
import { Heading } from "@/components/ui/heading";

// Loop's page: 720px centred column, 32px padding (16px under 1000px wide).
const COLUMN = "mx-auto w-full max-w-[752px] px-4 min-[1000px]:max-w-[784px] min-[1000px]:px-8";
/** Title, one line saying what the page is for, and at most a couple of actions. */
export function PageHeader({ title, description, children }: { title: string; description?: string; wide?: boolean; children?: ReactNode }) {
  return (
    <header className={`${COLUMN} flex flex-wrap items-center justify-between gap-3 pt-4 min-[1000px]:pt-8`}>
      <div className="grid gap-0.5">
        <Heading as="h1" size="lg">{title}</Heading>
        {description ? <p className="text-muted-foreground">{description}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </header>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  return <div className={`${COLUMN} grid gap-3 pt-4 pb-8`}>{children}</div>;
}

/** Settings-style page: a section nav on the left, frames on the right. */
export function SplitBody({ nav, children }: { nav: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-6xl items-start gap-8 px-4 pt-6 pb-16 md:grid-cols-[200px_1fr] md:px-8">
      <div className="md:sticky md:top-6">{nav}</div>
      <div className="grid min-w-0 gap-6">{children}</div>
    </div>
  );
}
