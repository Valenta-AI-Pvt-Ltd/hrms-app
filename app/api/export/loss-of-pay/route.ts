import { NextResponse } from "next/server"
import { toCsv } from "@/lib/csv"
import { csvResponse, MAX_EXPORT_ROWS, recordExport, startExport } from "@/lib/export"
import { LOP_HEAD, lopCsvRow } from "@/lib/loss-of-pay"
import { lopReport } from "@/server/loss-of-pay"

export const runtime = "nodejs"

/** A month's loss of pay as a CSV file for payroll: the same people as the page. */
export async function GET(req: Request) {
  const started = await startExport(req)
  if ("response" in started) return started.response
  const { actor, url } = started
  try {
    const r = await lopReport(actor, { month: url.searchParams.get("month") ?? undefined })
    const dept = url.searchParams.get("department")
    const find = (url.searchParams.get("q") ?? "").trim().toLowerCase()
    const rows = r.lines
      .filter((l) => (!dept || l.department === dept) && (!find || [l.name, l.code ?? "", l.manager ?? ""].some((v) => v.toLowerCase().includes(find))))
      .slice(0, MAX_EXPORT_ROWS)
      .map(lopCsvRow)
    await recordExport(actor, "loss-of-pay", rows.length)
    return csvResponse(toCsv(LOP_HEAD, rows), `loss-of-pay-${r.month}`)
  } catch (e) {
    console.error("[export] loss of pay", e)
    return new NextResponse("Could not create the export. Try again.", { status: 500 })
  }
}
