import { NextResponse } from "next/server"
import { toCsv } from "@/lib/csv"
import { csvResponse, recordExport, startExport } from "@/lib/export"
import { isHr, joinersExport } from "@/server/joiners"

export const runtime = "nodejs"

/** The onboarding candidates as a CSV file: the same rows as the page. */
export async function GET(req: Request) {
  const started = await startExport(req)
  if ("response" in started) return started.response
  const { actor } = started
  if (!isHr(actor)) return new NextResponse("Not found", { status: 404 })
  try {
    const { head, rows } = await joinersExport(actor)
    await recordExport(actor, "onboarding-candidates", rows.length)
    return csvResponse(toCsv(head, rows), "onboarding-candidates")
  } catch (e) {
    console.error("[export] onboarding", e)
    return new NextResponse("Could not create the export. Try again.", { status: 500 })
  }
}
