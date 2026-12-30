import { notFound } from "next/navigation"
import { ViewPage } from "@/components/analytics/view-page"
import type { Asked } from "@/lib/analytics/period"

export const metadata = { title: "Analytics" }

export default async function AnalyticsViewPage({ params, searchParams }: { params: Promise<{ orgSlug: string; view: string }>; searchParams: Promise<Asked> }) {
  const [{ orgSlug, view }, asked] = await Promise.all([params, searchParams])
  if (view === "overview") notFound() // it has its own address
  return ViewPage({ orgSlug, name: view, asked })
}
