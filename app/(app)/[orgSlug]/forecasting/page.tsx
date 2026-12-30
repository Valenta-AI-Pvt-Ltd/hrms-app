import { ForecastPage, type Asked } from "@/components/forecasting/page"

export const metadata = { title: "Forecasting" }
export const maxDuration = 300 // "Run forecast" goes on after its answer

export default async function ForecastingPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Asked> }) {
  return <ForecastPage orgSlug={(await params).orgSlug} name="overview" asked={await searchParams} />
}
