import { NextResponse } from "next/server"
import { notFound, payrollRoute } from "@/server/payroll/guard"
import { needsWorker, workSoon } from "@/server/payroll/jobs"

export const runtime = "nodejs"
export const maxDuration = 60

/** How far the calculation of a run is. The page asks for this every few seconds, and that also continues work that was left behind. */
export async function GET(req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params
  return payrollRoute(req, "getRunProgress", async ({ tx, actor }) => {
    const run = await tx.payrollRun.findFirst({ where: { id: runId, orgId: actor.orgId }, select: { status: true } })
    if (!run) throw notFound()
    if (run.status === "CALCULATING" && (await needsWorker(tx, actor.orgId, runId))) workSoon(actor.orgId)
    const jobs = await tx.payrollJob.groupBy({ by: ["status"], where: { runId, orgId: actor.orgId }, _count: true })
    const of = (s: string) => jobs.find((j) => j.status === s)?._count ?? 0
    return NextResponse.json({ status: run.status, total: jobs.reduce((n, j) => n + j._count, 0), done: of("DONE"), failed: of("FAILED") })
  })
}
