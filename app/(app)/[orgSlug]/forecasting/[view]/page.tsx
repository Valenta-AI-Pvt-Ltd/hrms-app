import { notFound } from "next/navigation"
import { ForecastPage, type Asked } from "@/components/forecasting/page"

export const metadata = { title: "Forecasting" }
export const maxDuration = 300 // "Run forecast" goes on after its answer

export default async function ForecastingViewPage({ params, searchParams }: { params: Promise<{ orgSlug: string; view: string }>; searchParams: Promise<Asked> }) {
  const { orgSlug, view } = await params
  if (view === "overview") notFound() // it has its own address
  return <ForecastPage orgSlug={orgSlug} name={view} asked={await searchParams} />
}
