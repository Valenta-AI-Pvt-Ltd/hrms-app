import { NextResponse } from "next/server"
import { toCsv } from "@/lib/csv"
import { csvResponse, param, recordExport, startExport } from "@/lib/export"
import { ackReport } from "@/server/files"

export const runtime = "nodejs"

/** The read-and-acknowledge report for one folder, as a CSV file. */
export async function GET(req: Request) {
  const started = await startExport(req)
  if ("response" in started) return started.response
  const { actor, url } = started
  const folderId = param(url, "folderId", 100)
  if (!folderId) return new NextResponse("Not found", { status: 404 })
  try {
    const { head, rows } = await ackReport(actor, folderId)
    await recordExport(actor, "file-acknowledgements", rows.length)
    return csvResponse(toCsv(head, rows), "file-acknowledgements")
  } catch (e) {
    console.error("[export] file-acks", e)
    return new NextResponse("Could not create the export. Try again.", { status: 500 })
  }
}
