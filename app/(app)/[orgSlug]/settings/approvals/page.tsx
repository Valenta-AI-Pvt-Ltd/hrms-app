import Link from "next/link"
import { requirePageRole } from "@/lib/access"
import { getOrgSettings } from "@/lib/settings"
import { ApprovalSettings } from "@/components/settings/approval-settings"

export const metadata = { title: "Approvals" }

export default async function ApprovalSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const s = await getOrgSettings(actor.orgId)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link href={`/${orgSlug}/settings`} className="text-sm text-gray-500 hover:text-ink">← Settings</Link>
        <span className="text-gray-300">/</span>
        <span className="text-sm font-medium">Approvals</span>
      </div>
      <div>
        <h1 className="text-2xl font-bold">Approvals</h1>
        <p className="mt-1 text-sm text-gray-500">
          Who approves leave and timesheets. One approval is enough. Nobody can approve their own request.
        </p>
      </div>
      <ApprovalSettings
        orgSlug={orgSlug}
        initial={{ leaveApprover: s.leaveApprover, timesheetApprover: s.timesheetApprover, approvalReminderDays: s.approvalReminderDays }}
      />
    </div>
  )
}
