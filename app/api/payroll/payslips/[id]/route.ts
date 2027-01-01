import { fileResponse } from "@/lib/file-response"
import { payrollRoute } from "@/server/payroll/guard"
import { payslipPdf } from "@/server/payroll/payslip-pdf"
import { payslipFile, payslipOf } from "@/server/payroll/payslips"

export const runtime = "nodejs"

/** The payslip as a PDF, shown in the browser. ?download=1 saves it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return payrollRoute(req, "downloadPayslip", async (c, url) => {
    const p = await payslipOf(c, { runEmployeeId: id }), pdf = await payslipPdf(p)
    return fileResponse({ name: payslipFile(p), contentType: "application/pdf", size: pdf.byteLength, body: new Blob([new Uint8Array(pdf)]).stream() }, url.searchParams.has("download"))
  }, 20_000)
}
