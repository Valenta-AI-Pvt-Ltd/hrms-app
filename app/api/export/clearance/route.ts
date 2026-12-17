import { NextResponse } from "next/server"
import { readClearanceFilters } from "@/lib/clearance"
import { toCsv } from "@/lib/csv"
import { csvResponse, MAX_EXPORT_ROWS, recordExport, startExport } from "@/lib/export"
import { CLEARANCE_HEAD, clearanceExport } from "@/server/clearance"
import { loadSigners, seesAllWith } from "@/server/clearance-signers"

export const runtime = "nodejs"

/** The exit clearances as a CSV file: the same people, filters and order as the page. */
export async function GET(req: Request) {
  const started = await startExport(req)
  if ("response" in started) return started.response
  const { actor, url } = started
  try {
    const signers = await loadSigners(actor.orgId)
    const filters = readClearanceFilters(Object.fromEntries(url.searchParams), seesAllWith(actor, signers))
    const rows = (await clearanceExport(actor, filters, signers)).slice(0, MAX_EXPORT_ROWS)
    await recordExport(actor, "clearance", rows.length)
    return csvResponse(toCsv(CLEARANCE_HEAD, rows), "clearance")
  } catch (e) {
    console.error("[export] clearance", e)
    return new NextResponse("Could not create the export. Try again.", { status: 500 })
  }
}
