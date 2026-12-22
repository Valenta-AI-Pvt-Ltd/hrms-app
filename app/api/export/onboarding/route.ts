import { NextResponse } from "next/server"
import { toCsv } from "@/lib/csv"
import { csvResponse, MAX_EXPORT_ROWS, recordExport, startExport } from "@/lib/export"
import { readOnboardingFilters } from "@/lib/onboarding"
import { isHr } from "@/server/it-assets"
import { ONBOARDING_HEAD, onboardingExport } from "@/server/onboarding"

export const runtime = "nodejs"

/** The onboarding checklists as a CSV file: the same people, filters and order as the page. */
export async function GET(req: Request) {
  const started = await startExport(req)
  if ("response" in started) return started.response
  const { actor, url } = started
  try {
    const rows = (await onboardingExport(actor, readOnboardingFilters(Object.fromEntries(url.searchParams), isHr(actor)))).slice(0, MAX_EXPORT_ROWS)
    await recordExport(actor, "onboarding", rows.length)
    return csvResponse(toCsv(ONBOARDING_HEAD, rows), "onboarding")
  } catch (e) {
    console.error("[export] onboarding", e)
    return new NextResponse("Could not create the export. Try again.", { status: 500 })
  }
}
