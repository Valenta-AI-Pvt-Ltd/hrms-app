import { NextResponse } from "next/server"
import { toCsv } from "@/lib/csv"
import { csvResponse, MAX_EXPORT_ROWS, recordExport, startExport } from "@/lib/export"
import { readExitFilters } from "@/lib/general"
import { EXIT_HEAD, exitsExport } from "@/server/exit-interviews"
import { isHr } from "@/server/it-assets"

export const runtime = "nodejs"

/** The exit interviews as a CSV file: the same people, filters and order as the page. */
export async function GET(req: Request) {
  const started = await startExport(req)
  if ("response" in started) return started.response
  const { actor, url } = started
  try {
    const rows = (await exitsExport(actor, readExitFilters(Object.fromEntries(url.searchParams), isHr(actor)))).slice(0, MAX_EXPORT_ROWS)
    await recordExport(actor, "exit-interviews", rows.length)
    return csvResponse(toCsv(EXIT_HEAD, rows), "exit-interviews")
  } catch (e) {
    console.error("[export] exit interviews", e)
    return new NextResponse("Could not create the export. Try again.", { status: 500 })
  }
}
