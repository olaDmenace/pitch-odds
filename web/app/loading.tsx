import Skeleton, { SkeletonGroup } from '@/components/ui/Skeleton'

// Skeletons sit in the final layout and wait 200ms before showing, so a fast load never
// flashes one.
export default function Loading() {
  return (
    <SkeletonGroup className="wrap pb-16 pt-8 lg:pt-12">
      <Skeleton className="h-3 w-48" />
      <Skeleton className="mt-3 h-[58px] w-64" />
      <div className="mt-8 grid gap-3 lg:grid-cols-12 lg:gap-6">
        <Skeleton className="h-[280px] rounded-lg! lg:col-span-8" />
        <Skeleton className="h-[280px] rounded-lg! lg:col-span-4" />
      </div>
      <div className="mt-10 grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))]">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-[214px] rounded-md!" />
        ))}
      </div>
    </SkeletonGroup>
  )
}
