import { NextResponse } from "next/server"
import { toCsv } from "@/lib/csv"
import { csvResponse, MAX_EXPORT_ROWS, recordExport, startExport } from "@/lib/export"
import { readRequestFilters } from "@/lib/hr-desk"
import { EXPORT_HEAD, exportRows, findRequests } from "@/server/hr-desk"
import { isHr } from "@/server/it-assets"

export const runtime = "nodejs"

/** The HR requests as a CSV file: the same people, filters and order as the page. */
export async function GET(req: Request) {
  const started = await startExport(req)
  if ("response" in started) return started.response
  const { actor, url } = started
  try {
    const { rows } = await findRequests(actor, readRequestFilters(Object.fromEntries(url.searchParams), isHr(actor)))
    const some = rows.slice(0, MAX_EXPORT_ROWS)
    await recordExport(actor, "hr-requests", some.length)
    return csvResponse(toCsv(EXPORT_HEAD, exportRows(some)), "hr-requests")
  } catch (e) {
    console.error("[export] hr requests", e)
    return new NextResponse("Could not create the export. Try again.", { status: 500 })
  }
}
