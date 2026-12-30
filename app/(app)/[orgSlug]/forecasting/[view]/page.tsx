import { notFound, redirect } from "next/navigation"
import { ForecastPage, type Asked } from "@/components/forecasting/page"

export const metadata = { title: "Forecasting" }
export const maxDuration = 300 // "Run forecast" goes on after its answer

export default async function ForecastingViewPage({ params, searchParams }: { params: Promise<{ orgSlug: string; view: string }>; searchParams: Promise<Asked> }) {
  const { orgSlug, view } = await params
  if (view === "overview") notFound() // it has its own address
  // Accuracy is now part of History and accuracy
  if (view === "accuracy") { const q = new URLSearchParams(Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))); redirect(`/${orgSlug}/forecasting/history${q.size ? `?${q}` : ""}`) }
  return <ForecastPage orgSlug={orgSlug} name={view} asked={await searchParams} />
}
