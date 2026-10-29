"use client";

import Link from "next/link";

/** A page failed to load: say so plainly and offer a way forward. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="max-w-2xl space-y-4">
      <p className="kicker">Something went wrong</p>
      <h1 className="serif text-[2rem] leading-tight font-semibold sm:text-5xl">This page couldn&apos;t be loaded</h1>
      <p className="text-ink-2">
        The data behind this page couldn&apos;t be read. This is usually temporary. If it keeps happening, the local database may
        need to be rebuilt with <code className="rounded-sm bg-surface-2 px-1">npm run ingest</code>.
      </p>
      {error.digest && <p className="text-xs text-ink-2">Reference: {error.digest}</p>}
      <div className="flex flex-wrap gap-3">
        <button onClick={reset} className="btn-primary">
          Try again
        </button>
        <Link href="/" className="btn-secondary">
          Go to the home page
        </Link>
      </div>
    </div>
  );
}
