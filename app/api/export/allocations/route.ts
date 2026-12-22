import { NextResponse } from "next/server"
import { toCsv } from "@/lib/csv"
import { csvResponse, MAX_EXPORT_ROWS, recordExport, startExport } from "@/lib/export"
import { readAllocationFilters } from "@/lib/general"
import { ALLOCATION_HEAD, allocationsExport } from "@/server/allocations"
import { isHr } from "@/server/it-assets"

export const runtime = "nodejs"

/** The allocation logs as a CSV file: the same people, filters and order as the page. */
export async function GET(req: Request) {
  const started = await startExport(req)
  if ("response" in started) return started.response
  const { actor, url } = started
  try {
    const rows = (await allocationsExport(actor, readAllocationFilters(Object.fromEntries(url.searchParams), isHr(actor)))).slice(0, MAX_EXPORT_ROWS)
    await recordExport(actor, "allocations", rows.length)
    return csvResponse(toCsv(ALLOCATION_HEAD, rows), "allocation-logs")
  } catch (e) {
    console.error("[export] allocations", e)
    return new NextResponse("Could not create the export. Try again.", { status: 500 })
  }
}
