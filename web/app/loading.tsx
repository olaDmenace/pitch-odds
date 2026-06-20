export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="h-9 w-40 animate-pulse rounded bg-surface" />
      <div className="mt-6 space-y-2.5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-[72px] animate-pulse rounded-2xl border border-bd bg-bg" />
        ))}
      </div>
    </div>
  )
}
