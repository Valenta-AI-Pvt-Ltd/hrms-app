import Link from "next/link"
import { notFound } from "next/navigation"
import { Inbox, CheckCircle2, AlertTriangle, CheckCheck, Hourglass, Layers, CalendarOff, Clock, UserRoundPen, FileText } from "lucide-react"
import { TravelFigures, type TravelFigure } from "@/components/travel/figures"
import { auth } from "@/lib/auth"
import { getApprovalRows, type ApprovalRow } from "@/server/employees-people"
import { ApprovalsTable } from "@/components/people/approvals-table"
import { ProfileRequests } from "@/components/people/profile-requests"
import { FormRequests } from "@/components/people/form-requests"
import { requireActor } from "@/lib/access"
import { formRequestRows } from "@/server/related-forms"
import { PROFILE_REVIEWERS, profileRequestRows } from "@/server/profile-requests"

export default async function ApprovalsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ type?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams
  const session = await auth()

  let actor
  let rows: ApprovalRow[]
  try {
    actor = await requireActor(orgSlug)
    rows = await getApprovalRows(orgSlug, { userId: session?.user?.id, orgId: session?.user?.orgId }, sp.type)
  } catch {
    notFound()
  }

  // HR only. Never part of the ticked list: somebody should look at each change.
  const isHr = PROFILE_REVIEWERS.includes(actor.role)
  const profiles = !sp.type || sp.type === "Profile" ? await profileRequestRows(actor) : []
  const forms = !sp.type || sp.type === "Forms" ? await formRequestRows(actor) : []
  if (sp.type === "Profile" || sp.type === "Forms") rows = []
  const total = rows.length + profiles.length + forms.length

  const types = [
    { key: undefined, label: "All requests", icon: Layers },
    { key: "Leave", label: "Leave", icon: CalendarOff },
    { key: "Timesheet", label: "Timesheets", icon: Clock },
    ...(isHr ? [{ key: "Profile", label: "Profile changes", icon: UserRoundPen }, { key: "Forms", label: "Forms", icon: FileText }] : []),
  ]

  const safe = rows.filter((r) => r.safe).length
  const overdue = rows.filter((r) => r.overdue).length
  const figures: TravelFigure[] = [
    { label: "Waiting for you", value: total, note: total === 1 ? "request" : "requests", icon: Inbox, tone: "brand" },
    { label: "Safe to approve", value: safe, note: "ticked for you", icon: CheckCircle2, tone: "green" },
    { label: "Check first", value: total - safe, note: "look before you approve", icon: AlertTriangle, tone: "amber", alert: total - safe > 0 },
    { label: "Waiting too long", value: overdue, note: overdue ? "past the usual time" : "none overdue", icon: Hourglass, tone: "red" },
  ]

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3.5">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden><CheckCheck className="h-6 w-6" /></span>
        <div className="min-w-0">
        <p className="text-[13px] text-muted">Employees</p>
        <h1 className="text-xl sm:text-2xl font-semibold text-ink leading-tight">Approvals</h1>
        <p className="text-sm text-muted mt-1">
          {total === 0
            ? "Nothing is waiting for you."
            : `${total} ${total === 1 ? "request is" : "requests are"} waiting for you.${rows.length ? " Safe ones are ticked for you." : ""}`}
        </p>
        </div>
      </div>

      {/* Summary strip */}
      <TravelFigures items={figures} />

      {/* Request type */}
      <nav aria-label="Request type">
        <ul className="inline-flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-line bg-white p-1 [scrollbar-width:none]">
          {types.map((t) => {
            const on = sp.type === t.key
            return (
              <li key={t.label}>
                <Link
                  href={`/${orgSlug}/people/approvals${t.key ? "?type=" + t.key : ""}`}
                  aria-current={on ? "page" : undefined}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                    on ? "bg-ink text-white" : "text-muted hover:bg-page hover:text-ink"
                  }`}
                >
                  <t.icon className="h-4 w-4" aria-hidden />
                  {t.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      {isHr && (!sp.type || sp.type === "Profile") && <ProfileRequests rows={profiles} orgSlug={orgSlug} />}
      {isHr && (!sp.type || sp.type === "Forms") && <FormRequests rows={forms} orgSlug={orgSlug} />}
      {(rows.length > 0 || total === 0) && <ApprovalsTable key={sp.type ?? "all"} rows={rows} orgSlug={orgSlug} />}
    </div>
  )
}
