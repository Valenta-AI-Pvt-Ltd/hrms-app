import { textFile } from "@/lib/file-response"
import { journalFile } from "@/server/payroll/accounts"
import { payrollRoute } from "@/server/payroll/guard"

export const runtime = "nodejs"

/** The journal as CSV, or with ?format=tally as XML for TallyPrime */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return payrollRoute(req, "downloadJournal", async (c, url) => textFile(await journalFile(c, id, url.searchParams.get("format") === "tally" ? "tally" : "csv")), 20_000)
}
