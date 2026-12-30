import { CheckCheck } from "lucide-react"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole } from "@/lib/access"
import { getOrgSettings } from "@/lib/settings"
import { ApprovalSettings } from "@/components/settings/approval-settings"

export const metadata = { title: "Approvals" }

export default async function ApprovalSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const s = await getOrgSettings(actor.orgId)

  return (
    <div className="space-y-5">
      <SettingsHeader icon={CheckCheck} title="Approvals" description={<>
        Who approves leave and timesheets, and when to remind them.
        <span className="mt-2 flex flex-wrap gap-2 text-xs font-medium">
          <span className="rounded-full border border-line bg-white px-3 py-1">One approval is enough</span>
          <span className="rounded-full border border-line bg-white px-3 py-1">Nobody approves their own request</span>
        </span>
      </>} />
      <ApprovalSettings
        orgSlug={orgSlug}
        initial={{ leaveApprover: s.leaveApprover, timesheetApprover: s.timesheetApprover, approvalReminderDays: s.approvalReminderDays }}
      />
    </div>
  )
}
