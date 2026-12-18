import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Libre_Baskerville } from "next/font/google";
import { AccountMenu } from "@/components/account-menu";
import { FamilyProvider } from "@/components/family-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { themeScript } from "@/lib/theme";
import "./globals.css";

const sans = Geist({ variable: "--font-geist", subsets: ["latin"] });
const serif = Libre_Baskerville({ variable: "--font-baskerville", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "Benbow Books",
  description: "A browsable catalog of the family library.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the inline theme script sets data-theme on <html> before React hydrates.
    <html lang="en" className={`${sans.variable} ${serif.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        <FamilyProvider>
          <header className="border-b border-border">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5">
              <Link href="/" className="font-serif text-2xl font-bold text-accent">
                Benbow Books
              </Link>
              <div className="flex items-center gap-4">
                <AccountMenu />
                <ThemeToggle />
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
        </FamilyProvider>
      </body>
    </html>
  );
}
