import { textFile } from "@/lib/file-response"
import { returnInput } from "@/lib/payroll/inputs"
import { parse, payrollRoute } from "@/server/payroll/guard"
import { returnFile } from "@/server/payroll/returns"

export const runtime = "nodejs"

/** The data of one return: ?kind=PF&month=2027-04 */
export async function GET(req: Request) {
  return payrollRoute(req, "downloadFiling", async (c, url) => textFile(await returnFile(c, parse(returnInput, Object.fromEntries(url.searchParams)))), 20_000)
}
