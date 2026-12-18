import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Libre_Baskerville } from "next/font/google";
import "./globals.css";

const sans = Geist({ variable: "--font-geist", subsets: ["latin"] });
const serif = Libre_Baskerville({ variable: "--font-baskerville", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "Benbow Books",
  description: "A browsable catalog of the family library.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        <header className="border-b border-border">
          <div className="mx-auto max-w-6xl px-4 py-5">
            <Link href="/" className="font-serif text-2xl font-bold text-accent">
              Benbow Books
            </Link>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
