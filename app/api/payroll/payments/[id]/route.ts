import { textFile } from "@/lib/file-response"
import { payrollRoute } from "@/server/payroll/guard"
import { bankFile } from "@/server/payroll/payments"

export const runtime = "nodejs"

/** The file for the bank, after the release. It has full account numbers. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return payrollRoute(req, "downloadBankFile", async (c) => textFile(await bankFile(c, id)), 20_000)
}
