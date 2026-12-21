import { NextResponse } from "next/server"
import { toCsv } from "@/lib/csv"
import { csvResponse, MAX_EXPORT_ROWS, recordExport, startExport } from "@/lib/export"
import { readTravelFilters } from "@/lib/travel"
import { travelExport } from "@/server/travel"

export const runtime = "nodejs"

/** Travel requests or expenses as a CSV file: the same rows, and filters, as the page. */
export async function GET(req: Request) {
  const started = await startExport(req)
  if ("response" in started) return started.response
  const { actor, url } = started
  const tab = url.searchParams.get("tab") === "expenses" ? "expenses" : "requests"
  try {
    const sp = Object.fromEntries(url.searchParams.entries())
    const filters = { ...readTravelFilters(sp), page: 1, size: MAX_EXPORT_ROWS }
    const { head, rows } = await travelExport(actor, tab, filters)
    await recordExport(actor, `travel-${tab}`, rows.length)
    return csvResponse(toCsv(head, rows.slice(0, MAX_EXPORT_ROWS)), `travel-${tab}`)
  } catch (e) {
    console.error("[export] travel", e)
    return new NextResponse("Could not create the export. Try again.", { status: 500 })
  }
}
