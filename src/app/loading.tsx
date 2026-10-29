/** Shown while a page's data loads; keeps the page's shape so nothing jumps. */
export default function Loading() {
  return (
    <div className="animate-pulse space-y-6 motion-reduce:animate-none" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="h-4 w-48 rounded-sm bg-surface-2" />
      <div className="h-12 w-2/3 max-w-xl rounded-sm bg-surface-2" />
      <div className="h-5 w-full max-w-2xl rounded-sm bg-surface-2" />
      <div className="h-28 w-full rounded-md bg-surface-2" />
      <div className="space-y-3 border-t border-rule pt-5">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-6 rounded-sm bg-surface-2" style={{ width: `${90 - i * 7}%` }} />
        ))}
      </div>
    </div>
  );
}
