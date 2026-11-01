import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="max-w-2xl space-y-4">
      <p className="kicker">Not found</p>
      <h1 className="serif text-[2rem] leading-tight font-semibold sm:text-5xl">We couldn&apos;t find that page</h1>
      <p className="text-ink-2">
        That member, policy, vote or electorate isn&apos;t in the data loaded here. It may have been renamed, or the link may be
        mistyped.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href="/" className="btn-primary">
          Search for a member
        </Link>
        <Link href="/elections" className="btn-secondary">
          Browse elections
        </Link>
      </div>
    </div>
  );
}
