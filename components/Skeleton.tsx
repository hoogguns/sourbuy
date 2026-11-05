/** Instant placeholders shown by loading.tsx while a server page renders, so taps feel answered right away. */
export function PageSkeleton({ cards = 3, wide = false }: { cards?: number; wide?: boolean }) {
  return (
    <div className={`mx-auto ${wide ? "max-w-7xl" : "max-w-2xl"} px-4 py-8`} aria-busy="true" aria-label="Loading">
      <div className="h-4 w-28 animate-pulse rounded bg-mist" />
      <div className="mt-3 h-10 w-3/4 animate-pulse rounded-xl bg-mist" />
      <div className="mt-6 h-36 animate-pulse rounded-[var(--radius-card)] bg-mist" />
      <div className="mt-4 space-y-3">
        {Array.from({ length: cards }, (_, i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-mist" />)}
      </div>
    </div>
  );
}
