import { textFile } from "@/lib/file-response"
import { reportInput } from "@/lib/payroll/inputs"
import { parse, payrollRoute } from "@/server/payroll/guard"
import { reportFile } from "@/server/payroll/reports"

export const runtime = "nodejs"

/** A report as CSV: ?kind=REGISTER&month=2027-04 */
export async function GET(req: Request) {
  return payrollRoute(req, "exportReport", async (c, url) => textFile(await reportFile(c, parse(reportInput, Object.fromEntries(url.searchParams)))), 20_000)
}
