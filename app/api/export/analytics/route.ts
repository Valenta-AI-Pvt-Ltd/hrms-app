import { NextResponse } from "next/server"
import { CSV_HEAD, csvRows } from "@/lib/analytics/view"
import { toCsv } from "@/lib/csv"
import { csvResponse, MAX_EXPORT_ROWS, param, recordExport, startExport } from "@/lib/export"
import { isoDay } from "@/lib/dates"
import { loadScope, need, NotAllowed } from "@/server/analytics/scope"
import { loadView, VIEWS, type ViewName } from "@/server/analytics/views"

export const runtime = "nodejs"

/** One analytics page as a CSV file: the same figures, charts and table, for the same people. */
export async function GET(req: Request) {
  const started = await startExport(req)
  if ("response" in started) return started.response
  const { actor, url } = started
  const view = param(url, "view", 20) ?? ""
  // Payroll is switched off until there are pay runs, so it cannot be downloaded either
  if (!Object.hasOwn(VIEWS, view) || view === "payroll") return new NextResponse("Not found", { status: 404 })
  try {
    need(actor, "analytics.export")
    const s = await loadScope(actor, Object.fromEntries(url.searchParams))
    const rows = csvRows(await loadView(s, view as ViewName)).slice(0, MAX_EXPORT_ROWS)
    await recordExport(actor, `analytics-${view}`, rows.length)
    return csvResponse(toCsv(CSV_HEAD, rows), `${view}-${isoDay(s.period.from)}-to-${isoDay(s.period.to)}`)
  } catch (e) {
    if (e instanceof NotAllowed) return new NextResponse("Not found", { status: 404 })
    console.error("[export] analytics", e)
    return new NextResponse("Could not create the export. Try again.", { status: 500 })
  }
}
