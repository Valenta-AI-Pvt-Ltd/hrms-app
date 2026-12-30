import { requirePageRole } from "@/lib/access"
import { LeaveTypeEditor } from "@/components/settings/leave-type-editor"
import { leavePolicyRows } from "@/server/leave-policy"

export const metadata = { title: "Add leave type" }

export default async function NewLeaveTypePage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const { year, rows } = await leavePolicyRows(actor)
  return <LeaveTypeEditor orgSlug={orgSlug} year={year} takenCodes={rows.map((r) => r.code)} />
}
