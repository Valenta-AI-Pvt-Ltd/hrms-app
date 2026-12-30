import { NextResponse } from "next/server"
import { toCsv } from "@/lib/csv"
import { isoDay } from "@/lib/dates"
import { csvResponse, param, recordExport, startExport } from "@/lib/export"
import { METRICS } from "@/lib/forecast/types"
import { need, NotAllowed } from "@/server/analytics/scope"
import { loadWho, openForecast } from "@/server/forecasting/load"

export const runtime = "nodejs"

const HEAD = ["Kind", "Date", "Value", "Likely from (80%)", "Likely to (80%)", "From (95%)", "To (95%)", "Unit", "Method", "Made on"]

/** One forecast as a CSV file: the past, then what is expected with its range. */
export async function GET(req: Request) {
  const started = await startExport(req)
  if ("response" in started) return started.response
  const { actor, url } = started
  try {
    need(actor, "analytics.export")
    const f = await openForecast(await loadWho(actor, {}), param(url, "id", 40) ?? "")
    if (!f.result) return new NextResponse("Not found", { status: 404 })
    const { unit } = METRICS[f.metric], made = isoDay(new Date(f.madeOn))
    const rows = [
      ...f.result.actual.map((p) => ["Actual", p.day, p.value, "", "", "", "", unit, "", ""]),
      ...f.result.ahead.map((p) => ["Forecast", p.day, p.value, p.low80, p.high80, p.low95, p.high95, unit, f.method ?? "", made]),
    ]
    await recordExport(actor, `forecast-${f.metric}`, rows.length)
    return csvResponse(toCsv(HEAD, rows), `forecast-${f.metric}`)
  } catch (e) {
    if (e instanceof NotAllowed) return new NextResponse("Not found", { status: 404 })
    console.error("[export] forecast", e)
    return new NextResponse("Could not create the export. Try again.", { status: 500 })
  }
}
