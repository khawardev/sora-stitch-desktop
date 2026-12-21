import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ThemeProvider } from "next-themes";
import "./globals.css";
import { Toasts } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { THEME_KEY } from "@/lib/theme";

export const metadata: Metadata = {
  title: { default: "SoraStitch — Cross-stitch pattern studio for Etsy sellers", template: "%s · SoraStitch" },
  description: "Turn artwork into sellable cross-stitch patterns: editable charts, printable PDFs, listing photos and SEO, all in one studio.",
};
// Variable Inter (with its optical-size axis) for the whole UI, like Loop.
const sans = Inter({ subsets: ["latin"], axes: ["opsz"], variable: "--font-inter", display: "swap" });

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={sans.variable} suppressHydrationWarning>
      <body suppressHydrationWarning>
        <ThemeProvider attribute="class" storageKey={THEME_KEY} defaultTheme="system" enableSystem disableTransitionOnChange>
          <TooltipProvider>{children}</TooltipProvider>
          <Toasts position="bottom-center" />
        </ThemeProvider>
      </body>
    </html>
  );
}
