import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/figtree";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { siteUrl } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Saltroad: recipes from everywhere", template: "%s | Saltroad" },
  description: "A members' cookbook of recipes from around the world, searchable by ingredient, cuisine, diet and time.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-gold focus:p-3">Skip to content</a>
        <SiteHeader />
        <main id="main" className="flex-1">{children}</main>
        <footer className="mt-24 bg-mist py-10 text-[15px]">
          <div className="wrap flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
            <p className="font-display text-xl font-bold">Saltroad</p>
            <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
              <Link className="hover:underline" href="/recipes">All recipes</Link>
              <Link className="hover:underline" href="/membership">Membership</Link>
              <Link className="hover:underline" href="/activate">Activate a code</Link>
              <Link className="hover:underline" href="/credits">Photo credits</Link>
            </nav>
            <p className="basis-full text-ink-soft">Dietary labels describe the listed ingredients. If you have an allergy, always check the packaging.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
