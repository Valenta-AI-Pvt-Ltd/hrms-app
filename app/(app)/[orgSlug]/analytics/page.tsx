import { ViewPage } from "@/components/analytics/view-page"
import type { Asked } from "@/lib/analytics/period"

export const metadata = { title: "Analytics" }

export default async function AnalyticsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Asked> }) {
  const [{ orgSlug }, asked] = await Promise.all([params, searchParams])
  return ViewPage({ orgSlug, name: "overview", asked })
}
