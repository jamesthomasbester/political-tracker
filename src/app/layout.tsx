import type { Metadata } from "next";
import Link from "next/link";
import { Tooltip } from "@/components/Tooltip";
import "./globals.css";

export const metadata: Metadata = {
  title: "Political Tracker",
  description: "How Australia's federal MPs vote, made easier to explore and compare.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-AU">
      <body className="min-h-screen antialiased">
        <header className="border-b border-line bg-surface">
          <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="font-semibold">
              Political Tracker
            </Link>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
              <Link href="/" className="hover:text-ink">Members</Link>
              <Link href="/compare" className="hover:text-ink">Compare</Link>
              <Link href="/policies" className="hover:text-ink">Policies</Link>
              <Link href="/interests" className="hover:text-ink">Interests</Link>
              <Link href="/elections" className="hover:text-ink">Elections</Link>
              <Link href="/divisions" className="hover:text-ink">Recent votes</Link>
              <Link href="/about" className="hover:text-ink">About the data</Link>
            </div>
          </nav>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
        <footer className="mx-auto max-w-6xl px-4 pb-10 text-xs text-muted">
          Voting data from <a className="link" href="https://theyvoteforyou.org.au">They Vote For You</a>{" "}
          (OpenAustralia Foundation). Registers of interests from{" "}
          <a className="link" href="https://anucybernetics.github.io/peculiar-interests/">Peculiar Interests</a>{" "}
          (CC BY 4.0). Election results and donations from the Australian Electoral Commission. Postcodes from the ABS (CC BY 4.0).{" "}
          <Link className="link" href="/about">About the data</Link>
        </footer>
        <Tooltip />
      </body>
    </html>
  );
}
