import { LoadingScreen, SkeletonTable } from "@/components/ui/skeleton"

// The title and the menu come from the layout, so only the part below them is loading
export default function Loading() {
  return (
    <LoadingScreen>
      <SkeletonTable rows={6} cols={5} />
    </LoadingScreen>
  )
}
