import Link from "next/link"
import { ArrowLeft } from "lucide-react"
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
      <Link href={`/${orgSlug}/settings`} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> All settings</Link>
      <div>
        <h1 className="text-2xl font-bold text-ink">Approvals</h1>
        <p className="mt-1 text-sm text-muted">Who approves leave and timesheets, and when to remind them.</p>
        <ul className="mt-3 flex flex-wrap gap-2 text-xs font-medium text-muted">
          <li className="rounded-full border border-line bg-white px-3 py-1">One approval is enough</li>
          <li className="rounded-full border border-line bg-white px-3 py-1">Nobody approves their own request</li>
        </ul>
      </div>
      <ApprovalSettings
        orgSlug={orgSlug}
        initial={{ leaveApprover: s.leaveApprover, timesheetApprover: s.timesheetApprover, approvalReminderDays: s.approvalReminderDays }}
      />
    </div>
  )
}
