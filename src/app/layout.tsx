import type { Metadata } from "next";
import Link from "next/link";
import { Source_Sans_3, Source_Serif_4 } from "next/font/google";
import { Tooltip } from "@/components/Tooltip";
import { SiteNav } from "@/components/SiteNav";
import { THEME_INIT_SCRIPT, ThemeToggle } from "@/components/ThemeToggle";
import "./globals.css";

const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-source-serif", display: "swap", axes: ["opsz"] });
const sans = Source_Sans_3({ subsets: ["latin"], variable: "--font-source-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Political Tracker",
  description: "Independent, source-linked guide to how Australian members of parliament vote, what they declare and who funds them.",
};

/** Shared page width and gutters. */
const CONTAINER = "mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The theme script sets data-theme before hydration, so React shouldn't flag the difference.
    <html lang="en-AU" className={`${serif.variable} ${sans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <header className="border-b border-rule">
          <div className={`${CONTAINER} flex flex-wrap items-center gap-x-6 gap-y-3 pt-4`}>
            <Link href="/" className="flex shrink-0 items-center gap-3 py-1" aria-label="Political Tracker, home">
              <span aria-hidden className="serif text-[2.6rem] leading-none font-bold tracking-[-0.12em] text-accent">
                PT
              </span>
              <span className="serif text-2xl font-semibold tracking-tight">Political Tracker</span>
            </Link>
            <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-3 sm:ml-auto sm:w-auto">
              <ThemeToggle />
              <form action="/" role="search" className="order-first flex w-full min-w-0 sm:order-none sm:w-auto">
                <label htmlFor="site-search" className="sr-only">
                  Search by suburb, postcode, member or electorate
                </label>
                <input
                  id="site-search"
                  name="q"
                  placeholder="Suburb, postcode or member"
                  className="field min-h-10 w-full min-w-0 rounded-r-none sm:w-72"
                />
                <button className="btn-primary min-h-10 rounded-l-none px-3 text-sm">Search</button>
              </form>
            </div>
            <nav aria-label="Main" className="w-full">
              <SiteNav />
            </nav>
          </div>
        </header>
        <main id="main" className={`${CONTAINER} py-8 sm:py-10`}>
          {children}
        </main>
        <footer className="mt-12 border-t border-rule">
          <div className={`${CONTAINER} grid gap-4 py-8 text-sm text-ink-2 md:grid-cols-[auto_1fr]`}>
            <p className="serif text-lg font-semibold text-ink">Political Tracker</p>
            <p className="max-w-3xl">
              An independent, non-partisan guide built from public records. Votes from{" "}
              <a className="link" href="https://theyvoteforyou.org.au">They Vote For You</a> (OpenAustralia Foundation);
              registers of interests from{" "}
              <a className="link" href="https://anucybernetics.github.io/peculiar-interests/">Peculiar Interests</a> (CC BY 4.0);
              federal results and donations from the Australian Electoral Commission; Victorian results from the VEC;
              postcodes and suburbs from the ABS (CC BY 4.0).{" "}
              <Link className="link" href="/about">About the data</Link>
            </p>
          </div>
        </footer>
        <Tooltip />
      </body>
    </html>
  );
}
