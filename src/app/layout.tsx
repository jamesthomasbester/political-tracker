import type { Metadata } from "next";
import Link from "next/link";
import { Source_Sans_3, Source_Serif_4 } from "next/font/google";
import { Telemetry } from "@/components/Telemetry";
import { Tooltip } from "@/components/Tooltip";
import { SiteNav } from "@/components/SiteNav";
import { HeaderSearch } from "@/components/HeaderSearch";
import { THEME_INIT_SCRIPT, ThemeToggle } from "@/components/ThemeToggle";
import { SITE_NAME, SITE_URL } from "@/lib/seo";
import "./globals.css";

const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-source-serif", display: "swap", axes: ["opsz"] });
const sans = Source_Sans_3({ subsets: ["latin"], variable: "--font-source-sans", display: "swap" });

const DESCRIPTION = "Independent, source-linked guide to how Australian members of parliament vote, what they declare and who funds them.";

/** The fallback for pages without their own; every public page sets its title with pageMeta(). */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  description: DESCRIPTION,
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
          <div className={`${CONTAINER} flex flex-wrap items-center gap-x-6 gap-y-2.5 pt-3 sm:gap-y-3 sm:pt-4`}>
            <Link href="/" className="flex shrink-0 items-center gap-2.5 py-1 sm:gap-3" aria-label="Political Tracker, home">
              {/* The PT monogram, drawn as a mask so it takes the accent colour in light and dark themes. */}
              <span
                aria-hidden
                className="block size-9 shrink-0 bg-accent sm:size-11"
                style={{ mask: "url(/brand/pt-mark.png) center / contain no-repeat", WebkitMask: "url(/brand/pt-mark.png) center / contain no-repeat" }}
              />
              <span className="serif text-xl font-semibold tracking-tight sm:text-2xl">Political Tracker</span>
            </Link>
            <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-3 sm:ml-auto sm:w-auto">
              {/* On a phone the theme switch is in the footer, to keep the header short. */}
              <ThemeToggle name="theme-header" className="hidden sm:flex" />
              <HeaderSearch />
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
              <a className="link" href="https://theyvoteforyou.org.au">
                They Vote For You
              </a>{" "}
              (OpenAustralia Foundation); registers of interests from{" "}
              <a className="link" href="https://anucybernetics.github.io/peculiar-interests/">
                Peculiar Interests
              </a>{" "}
              (CC BY 4.0); federal results and donations from the Australian Electoral Commission; Victorian results from the VEC; postcodes
              and suburbs from the ABS (CC BY 4.0).{" "}
              <Link className="link" href="/about">
                About the data
              </Link>
            </p>
            <ThemeToggle name="theme-footer" className="sm:hidden" />
          </div>
        </footer>
        <Tooltip />
        <Telemetry />
      </body>
    </html>
  );
}
