import Skeleton, { SkeletonGroup } from '@/components/ui/Skeleton'

// Match page skeleton in the final layout (main column + side rail from 1024px).
export default function Loading() {
  return (
    <SkeletonGroup className="wrap pb-16 pt-8 lg:pt-12">
      <Skeleton className="h-3 w-56" />
      <Skeleton className="mt-3 h-10 w-80 max-w-full" />
      <div className="mt-8 grid gap-3 lg:grid-cols-12 lg:gap-6">
        <div className="grid gap-3 lg:col-span-8">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Skeleton className="h-[132px] rounded-md!" />
            <Skeleton className="h-[132px] rounded-md!" />
            <Skeleton className="h-[132px] rounded-md!" />
          </div>
          <Skeleton className="h-[180px] rounded-md!" />
          <Skeleton className="h-[140px] rounded-md!" />
        </div>
        <Skeleton className="h-[260px] rounded-md! lg:col-span-4" />
      </div>
    </SkeletonGroup>
  )
}
