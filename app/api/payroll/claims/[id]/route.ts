import { fileResponse } from "@/lib/file-response"
import { openBill } from "@/server/payroll/claims"
import { payrollRoute } from "@/server/payroll/guard"

export const runtime = "nodejs"

/** Opens the bill of a claim. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return payrollRoute(req, "openBill", async (c, url) => fileResponse(await openBill(c, id), url.searchParams.has("download")), 20_000)
}
