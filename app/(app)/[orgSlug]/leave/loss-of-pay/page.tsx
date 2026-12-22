import { LossOfPay } from "@/components/leave/loss-of-pay"
import { requireActor } from "@/lib/access"
import { canExport } from "@/lib/export"
import { lopReport } from "@/server/loss-of-pay"

export const metadata = { title: "Loss of pay" }

export default async function LossOfPayPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ month?: string; department?: string; q?: string }>
}) {
  const { orgSlug } = await params
  const asked = await searchParams
  const actor = await requireActor(orgSlug)
  const report = await lopReport(actor, { month: asked.month })
  return <LossOfPay key={report.month} orgSlug={orgSlug} report={report} department={asked.department ?? ""} q={asked.q ?? ""} canExport={canExport(actor.role)} />
}
