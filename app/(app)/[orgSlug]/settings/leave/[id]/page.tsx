import { notFound } from "next/navigation"
import { requirePageRole } from "@/lib/access"
import { LeaveTypeEditor } from "@/components/settings/leave-type-editor"
import { leavePolicyRows } from "@/server/leave-policy"

export const metadata = { title: "Edit leave type" }

export default async function EditLeaveTypePage({ params }: { params: Promise<{ orgSlug: string; id: string }> }) {
  const { orgSlug, id } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const { year, rows } = await leavePolicyRows(actor)
  const type = rows.find((r) => r.id === id)
  if (!type) notFound()
  return <LeaveTypeEditor orgSlug={orgSlug} year={year} original={type} takenCodes={rows.filter((r) => r.id !== id).map((r) => r.code)} />
}
