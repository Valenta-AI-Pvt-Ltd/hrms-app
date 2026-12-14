import { HomeSkeleton } from "@/components/ui/page-skeletons"

// Loading screen for Home. Every page below has its own loading.tsx, so this one only shows for Home.
export default function Loading() {
  return <HomeSkeleton />
}
