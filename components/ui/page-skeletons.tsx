import { LoadingScreen, Skeleton, SkeletonCard, SkeletonPageHeader, SkeletonRows, SkeletonTable } from "@/components/ui/skeleton"

/*
 * Loading screens shaped like each page, so the layout does not jump when the real page arrives.
 * Each route's loading.tsx picks the one that matches it.
 */

/** Figure strip: cells split by thin lines, like the real strips on Home, People and Celebrations. */
function StripSkeleton({ cells = 4 }: { cells?: number }) {
  return (
    <div
      className={`grid grid-cols-2 ${cells === 3 ? "sm:grid-cols-3" : "xl:grid-cols-4"} gap-px overflow-hidden rounded-xl border border-line bg-line`}
    >
      {Array.from({ length: cells }).map((_, i) => (
        <div key={i} className="relative bg-white px-5 py-4">
          <Skeleton className="absolute right-4 top-4 h-9 w-9 rounded-lg" />
          <Skeleton className="h-7 w-16" />
          <Skeleton className="mt-2.5 h-3.5 w-28" />
        </div>
      ))}
    </div>
  )
}

/** Small white card with a title line and some rows. */
function SideCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="rounded-xl border border-line bg-white px-5 py-4">
      <Skeleton className="h-4 w-32" />
      <div className="mt-4">
        <SkeletonRows rows={rows} badge={false} />
      </div>
    </div>
  )
}

/** Home: greeting, figure strip, tall chat card, and My day / Attention / Today on the right. */
export function HomeSkeleton() {
  return (
    <LoadingScreen label="Loading home">
      <div className="space-y-5">
        <SkeletonPageHeader actions={2} />
        <StripSkeleton />
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <div className="xl:col-span-2 flex h-[520px] flex-col rounded-2xl border border-line bg-white">
            <div className="flex items-center gap-2.5 px-5 py-3.5">
              <Skeleton className="h-8 w-8 rounded-lg" />
              <Skeleton className="h-4 w-28" />
            </div>
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6">
              <Skeleton className="h-12 w-12 rounded-2xl" />
              <Skeleton className="h-6 w-72 max-w-full" />
              <Skeleton className="h-3.5 w-96 max-w-full" />
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <Skeleton className="h-10 w-44 rounded-full" />
                <Skeleton className="h-10 w-40 rounded-full" />
                <Skeleton className="h-10 w-48 rounded-full" />
              </div>
            </div>
            <div className="px-5 pb-5">
              <Skeleton className="h-14 w-full rounded-2xl" />
            </div>
          </div>
          <div className="space-y-5">
            <SideCard rows={2} />
            <SideCard rows={3} />
            <SideCard rows={3} />
          </div>
        </div>
      </div>
    </LoadingScreen>
  )
}

/** People overview: header, filter toolbar, figure strip, approvals and department bars. */
export function PeopleOverviewSkeleton() {
  return (
    <LoadingScreen label="Loading people">
      <div className="space-y-5">
        <SkeletonPageHeader actions={4} />
        <StripSkeleton />
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <div className="xl:col-span-2 space-y-5">
            <SkeletonCard><SkeletonRows rows={3} /></SkeletonCard>
            <div className="h-[260px] rounded-2xl border border-line bg-white" />
          </div>
          <SkeletonCard>
            <div className="space-y-4">
              {["w-full", "w-4/5", "w-3/5", "w-2/5", "w-1/3", "w-1/4", "w-1/5"].map((w) => (
                <div key={w} className="space-y-1.5">
                  <div className="flex justify-between"><Skeleton className="h-3.5 w-28" /><Skeleton className="h-3.5 w-6" /></div>
                  <Skeleton className={`h-1.5 rounded-full ${w}`} />
                </div>
              ))}
            </div>
          </SkeletonCard>
        </div>
      </div>
    </LoadingScreen>
  )
}

/** Directory: header, then a department sidebar beside search, tabs and the people list. */
export function DirectorySkeleton() {
  return (
    <LoadingScreen label="Loading directory">
      <div className="space-y-5">
        <SkeletonPageHeader actions={1} />
        <div className="grid grid-cols-1 lg:grid-cols-[15rem_minmax(0,1fr)] gap-5">
          <div className="hidden lg:block space-y-2 rounded-xl border border-line bg-white p-3">
            <Skeleton className="h-3 w-24 mb-3" />
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between px-2 py-1.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3 w-6" />
              </div>
            ))}
          </div>
          <div className="space-y-4">
            <Skeleton className="h-10 w-full rounded-lg" />
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-10 w-96 max-w-full rounded-lg" />
              <Skeleton className="hidden sm:block h-9 w-40 rounded-full" />
            </div>
            <div className="rounded-xl border border-line bg-white px-4 py-2">
              <SkeletonRows rows={9} badge={false} />
            </div>
          </div>
        </div>
      </div>
    </LoadingScreen>
  )
}

/** Celebrations: header, 3-cell strip, the day-by-day timeline and new joiners. */
export function CelebrationsSkeleton() {
  return (
    <LoadingScreen label="Loading celebrations">
      <div className="space-y-5">
        <SkeletonPageHeader actions={0} />
        <StripSkeleton cells={3} />
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <div className="xl:col-span-2 rounded-xl border border-line bg-white">
            <div className="px-5 py-4"><Skeleton className="h-4 w-28" /></div>
            {[2, 4, 1, 2].map((n, i) => (
              <div key={i} className="flex gap-4 border-t border-line px-5 py-4">
                <Skeleton className="h-14 w-14 flex-shrink-0 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {Array.from({ length: n }).map((_, j) => (
                      <Skeleton key={j} className="h-12 rounded-lg" />
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <SideCard rows={5} />
        </div>
      </div>
    </LoadingScreen>
  )
}

/** Standard page: header with actions, figure strip and a table. Used by the remaining pages. */
export function PageSkeleton() {
  return (
    <LoadingScreen>
      <div className="space-y-5">
        <SkeletonPageHeader actions={2} />
        <StripSkeleton />
        <SkeletonTable rows={7} cols={5} />
      </div>
    </LoadingScreen>
  )
}

/** A form or settings page: header, then a card of label + field rows. */
export function FormSkeleton() {
  return (
    <LoadingScreen>
      <div className="max-w-3xl space-y-5">
        <SkeletonPageHeader actions={0} />
        <div className="rounded-xl border border-line bg-white p-5 sm:p-6 space-y-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-11 w-full rounded-lg" />
            </div>
          ))}
          <Skeleton className="h-11 w-36 rounded-lg" />
        </div>
      </div>
    </LoadingScreen>
  )
}
