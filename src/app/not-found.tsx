import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card p-8">
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="mt-2 text-ink-2">That member, policy or vote isn&apos;t in the database.</p>
      <Link href="/" className="mt-4 inline-block link">Back to members</Link>
    </div>
  );
}
