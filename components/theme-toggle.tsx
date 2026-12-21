"use client";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Monitor, Moon, Sun } from "@/components/ui/icons";

const NEXT: Record<string, string> = { light: "dark", dark: "system", system: "light" };
const noop = () => () => {};

// Cycles light → dark → system. Icon and label both wait for mount: the server can't know the saved theme,
// so before that it renders the "system" state the server also rendered.
export function ThemeToggle() {
  const { theme: saved = "system", setTheme } = useTheme();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const theme = mounted ? saved : "system";
  const next = NEXT[theme] ?? "system";
  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  return (
    <Button variant="ghost" size="icon" onClick={() => setTheme(next)} aria-label={`Theme: ${theme}. Switch to ${next}`}>
      <Icon />
    </Button>
  );
}
