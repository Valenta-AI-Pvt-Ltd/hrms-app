import { notFound } from "next/navigation"
import { requireActor } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import Link from "next/link"
import {
  ArrowLeft, Mail, Phone, Building2, Calendar, User, Award, MapPin, Briefcase, Clock, Globe, Layers, Lock,
  CalendarOff, Timer, CalendarCheck, Hourglass, Info, ChevronRight, KeyRound,
} from "lucide-react"
import { format } from "date-fns"
import { cn } from "@/lib/utils"
import { InviteButton } from "@/components/people/invite-button"
import { LeaverActions } from "@/components/people/leaver-actions"
import { getOrgSettings } from "@/lib/settings"
import { orgToday, orgWeekStart } from "@/lib/dates"
import { balancesFor, entitled } from "@/lib/leave-balances"
import { AdjustLeave } from "@/components/people/adjust-leave"
import { PhotoMenu } from "@/components/people/photo-menu"
import { Avatar } from "@/components/ui/avatar"

const HR_ROLES = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
function tenure(from: Date | null, today: Date) {
  if (!from) return "-"
  const months = Math.max(0, (today.getUTCFullYear() - from.getUTCFullYear()) * 12 + (today.getUTCMonth() - from.getUTCMonth()))
  if (months < 1) return "< 1 mo"
  if (months < 12) return `${months} mo`
  const y = Math.floor(months / 12)
  const m = months % 12
  return m ? `${y} yr ${m} mo` : `${y} yr`
}

// Leave request status: semantic colours (amber = waiting, green = approved, red = rejected)
const STATUS_CLS: Record<string, string> = {
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  APPROVED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  AUTO_APPROVED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-red-50 text-red-700 ring-red-200",
  CANCELLED: "bg-gray-50 text-gray-600 ring-gray-200",
}

const EMPLOYEE_STATUS_CLS: Record<string, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  ON_LEAVE: "bg-amber-50 text-amber-800 ring-amber-200",
  NOTICE_PERIOD: "bg-amber-50 text-amber-800 ring-amber-200",
  ON_HOLD: "bg-gray-50 text-gray-600 ring-gray-200",
  SEPARATED: "bg-gray-50 text-gray-600 ring-gray-200",
}

const pretty = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())

type IconType = React.ComponentType<{ className?: string }>

/** One label / value pair. Shows a dash instead of hiding, so the layout stays steady. */
function Field({ icon: Icon, label, value }: { icon: IconType; label: string; value?: string | null }) {
  return (
    <div className="flex items-start gap-3 min-w-0">
      <span className="h-9 w-9 rounded-lg bg-page text-muted flex items-center justify-center flex-shrink-0">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-muted">{label}</dt>
        <dd className={cn("text-[15px] break-words", value ? "font-medium text-ink" : "text-gray-400")}>
          {value || "Not added"}
        </dd>
      </div>
    </div>
  )
}

function Card({
  title,
  note,
  action,
  children,
  className,
}: {
  title: string
  note?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn("bg-white border border-line rounded-2xl", className)}>
      <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-line">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {note && <p className="text-xs text-muted mt-0.5">{note}</p>}
        </div>
        {action}
      </div>
      <div className="px-5 sm:px-6 py-5">{children}</div>
    </section>
  )
}

export default async function EmployeeProfilePage({
  params,
}: {
  params: Promise<{ orgSlug: string; id: string }>
}) {
  const { orgSlug, id } = await params

  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }

  const { timezone } = await getOrgSettings(actor.orgId)
  const today = orgToday(timezone)
  const year = today.getUTCFullYear()

  const employee = await unscopedPrisma.employee.findFirst({
    where: { id, orgId: actor.orgId },
    include: {
      user: { select: { name: true, email: true, image: true } },
      department: { select: { name: true } },
      location: { select: { name: true, city: true } },
      manager: { include: { user: { select: { name: true } } } },
      directReports: {
        include: { user: { select: { name: true } } },
        where: { status: "ACTIVE" },
      },
    },
  })
  if (!employee) notFound()

  const isHr = HR_ROLES.includes(actor.role)
  const isSelf = !!actor.employeeId && actor.employeeId === employee.id
  const isTheirManager = !!actor.employeeId && employee.managerId === actor.employeeId
  const canSeePrivate = isHr || isSelf || isTheirManager
  const canSeePersonal = isHr || isSelf // personal email, marital status, date of birth
  const canInvite = isHr && !isSelf
  const canEdit = isHr || isSelf

  // This year's balances through the shared function (creates missing rows, applies carry forward)
  const balancesToShow = canSeePrivate ? await balancesFor(actor.orgId, employee.id, year) : []
  const canAdjust = isHr && !isSelf
  const canOffboard = isHr && !isSelf

  // Numbers for the stat cards, only loaded when the viewer may see them
  const monthStart = new Date(Date.UTC(year, today.getUTCMonth(), 1))
  const thisMonday = orgWeekStart(timezone)

  const presentDays = canSeePrivate
    ? await unscopedPrisma.attendanceRecord.count({
        where: { orgId: actor.orgId, employeeId: employee.id, date: { gte: monthStart, lte: today }, checkIn: { not: null } },
      })
    : 0
  const sheet = canSeePrivate
    ? await unscopedPrisma.timesheet.findUnique({
        where: { employeeId_weekStart: { employeeId: employee.id, weekStart: thisMonday } },
        select: { totalHours: true },
      })
    : null
  const requests = canSeePrivate
    ? await unscopedPrisma.leaveRequest.findMany({
        where: { orgId: actor.orgId, employeeId: employee.id },
        include: { leaveType: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 5,
      })
    : []

  const leaveLeft = balancesToShow.reduce((a, b) => a + entitled(b) - b.used, 0)
  const initials = `${employee.firstName[0] ?? ""}${employee.lastName[0] ?? ""}`.toUpperCase()
  const avatarCls = "h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-brand text-white text-xl sm:text-2xl font-bold"
  const fullName = `${employee.firstName} ${employee.lastName}`
  const employmentType = employee.employeeTypeLabel ?? pretty(employee.employmentType)
  const fmtDate = (d: Date | null) => (d ? format(new Date(d), "d MMM yyyy") : null)

  const hasWork = !!(employee.companyName || employee.workMode || employee.workLocation || employee.shiftTimings || employee.serviceLine || employee.serviceRegion)

  const stats = [
    { label: "Leave left", value: String(leaveLeft), sub: "days this year", icon: CalendarOff },
    { label: "Hours this week", value: String(sheet?.totalHours ?? 0), sub: "of 40 scheduled", icon: Timer },
    { label: "Present", value: String(presentDays), sub: "days this month", icon: CalendarCheck },
    { label: "Tenure", value: tenure(employee.joinDate, today), sub: "with the company", icon: Hourglass },
  ]

  return (
    <div className="max-w-6xl space-y-5 sm:space-y-6">
      <Link
        href={`/${orgSlug}/people/directory`}
        className="inline-flex items-center gap-1.5 h-9 text-sm font-medium text-muted hover:text-ink transition-colors"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Back to directory
      </Link>

      {/* Header */}
      <section className="bg-white border border-line rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5">
          {isSelf ? (
            <PhotoMenu orgSlug={orgSlug} name={fullName} initials={initials} image={employee.user.image} avatarClassName={avatarCls} />
          ) : (
            <Avatar name={fullName} initials={initials} image={employee.user.image} className={avatarCls} />
          )}

          <div className="flex-1 min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-ink leading-tight break-words">
              {fullName}
              {isSelf && <span className="ml-2 align-middle text-sm font-medium text-muted">(you)</span>}
            </h1>
            <p className="text-[15px] text-muted mt-1">
              {employee.designation ?? "No designation"}
              <span aria-hidden> · </span>
              {employee.department?.name ?? "No department"}
            </p>

            <div className="flex flex-wrap items-center gap-2 mt-3">
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-page text-ink ring-1 ring-inset ring-line">
              {employee.employeeCode}
            </span>
            <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full ring-1 ring-inset", EMPLOYEE_STATUS_CLS[employee.status] ?? EMPLOYEE_STATUS_CLS.ON_HOLD)}>
              {pretty(employee.status)}
            </span>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-brand-tint text-brand">
              {employmentType}
            </span>
            {employee.employeeRole && (
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-brand-tint text-brand">
                {employee.employeeRole}
              </span>
            )}
            </div>
          </div>

          {canSeePrivate && (
            <a
              href={`mailto:${employee.user.email}`}
              className="h-10 px-4 inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-ink hover:bg-page self-start sm:self-center flex-shrink-0"
            >
              <Mail className="h-4 w-4" aria-hidden /> Email
            </a>
          )}
        </div>

        {employee.aboutMe && (
          <p className="mt-5 pt-5 border-t border-line text-[15px] leading-relaxed text-muted whitespace-pre-line">
            {employee.aboutMe}
          </p>
        )}
      </section>

      {/* Key numbers */}
      {canSeePrivate && (
        <section aria-label="Key numbers" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {stats.map(({ label, value, sub, icon: Icon }) => (
            <div key={label} className="rounded-2xl border border-line bg-white p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-medium text-muted">{label}</span>
                <span className="h-9 w-9 rounded-lg bg-brand-tint text-brand flex items-center justify-center flex-shrink-0">
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
              </div>
              <p className="mt-2 text-[26px] sm:text-[30px] font-semibold text-ink leading-none tabular-nums">{value}</p>
              <p className="mt-1.5 text-xs text-muted">{sub}</p>
            </div>
          ))}
        </section>
      )}

      {isSelf && !employee.phone && (
        <div role="note" className="flex items-start gap-3 rounded-xl bg-brand-tint px-4 py-3 text-sm text-ink">
          <Info className="h-5 w-5 text-brand flex-shrink-0 mt-px" aria-hidden />
          <p>Your phone number is not on file yet. <Link href={`/${orgSlug}/people/${employee.id}/edit`} className="font-semibold underline">Add it</Link>, or ask HR.</p>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 sm:gap-6 items-start">
        {/* Main column */}
        <div className="xl:col-span-2 space-y-5 sm:space-y-6">
          <Card title="Details" action={canEdit ? <Link href={`/${orgSlug}/people/${employee.id}/edit`} className="text-sm font-semibold text-brand hover:underline">Edit</Link> : undefined}>
            <dl className="grid gap-5 sm:grid-cols-2">
              {canSeePrivate && <Field icon={Mail} label="Work email" value={employee.user.email} />}
              {canSeePrivate && <Field icon={Phone} label="Phone" value={employee.phone} />}
              <Field icon={Building2} label="Department" value={employee.department?.name} />
              <Field icon={MapPin} label="Location" value={employee.location?.name} />
              <Field icon={Briefcase} label="Employment type" value={employmentType} />
              <Field icon={Calendar} label="Joined" value={fmtDate(employee.joinDate)} />
              <Field icon={User} label="Reports to" value={employee.manager ? `${employee.manager.firstName} ${employee.manager.lastName}` : null} />
              {canSeePrivate && <Field icon={Award} label="Level" value={employee.grade} />}
            </dl>
          </Card>

          <Card title="Work">
            {hasWork ? (
              <dl className="grid gap-5 sm:grid-cols-2">
                <Field icon={Building2} label="Company" value={employee.companyName} />
                <Field icon={Globe} label="Work mode" value={employee.workMode} />
                <Field icon={MapPin} label="Work location" value={employee.workLocation} />
                <Field icon={Clock} label="Shift timings" value={employee.shiftTimings} />
                <Field icon={Layers} label="Service line" value={employee.serviceLine} />
                <Field icon={Globe} label="Service region" value={employee.serviceRegion} />
              </dl>
            ) : (
              <p className="text-sm text-muted">No work details on file.</p>
            )}
          </Card>

          {canSeePersonal && (
            <Card title="Personal" note="Visible to HR and the person only">
              <dl className="grid gap-5 sm:grid-cols-2">
                <Field icon={Mail} label="Personal email" value={employee.personalEmail} />
                <Field icon={Calendar} label="Date of birth" value={fmtDate(employee.dateOfBirth)} />
                <Field icon={Lock} label="Marital status" value={employee.maritalStatus} />
              </dl>
            </Card>
          )}
        </div>

        {/* Side column */}
        <div className="space-y-5 sm:space-y-6">
          {canOffboard && (
            <Card title="Employment">
              <LeaverActions
                orgSlug={orgSlug}
                employeeId={employee.id}
                name={`${employee.firstName} ${employee.lastName}`.trim()}
                hasLeft={employee.status === "SEPARATED"}
                exitDate={employee.exitDate ? employee.exitDate.toISOString().slice(0, 10) : null}
                today={today.toISOString().slice(0, 10)}
              />
            </Card>
          )}

          {canInvite && employee.status !== "SEPARATED" && (
            <Card title="Sign-in access" action={<KeyRound className="h-5 w-5 text-muted" aria-hidden />}>
              <InviteButton orgSlug={orgSlug} employeeId={employee.id} />
            </Card>
          )}

          {canSeePrivate && (
            <Card title="Leave balances" note={String(year)}>
              {balancesToShow.length === 0 ? (
                <p className="text-sm text-muted">No leave types are set up yet.</p>
              ) : (
                <ul className="space-y-4">
                  {balancesToShow.map((b) => {
                    const total = entitled(b)
                    const remaining = total - b.used
                    const pct = total > 0 ? Math.min(100, Math.max(0, Math.round((remaining / total) * 100))) : 0
                    return (
                      <li key={b.id}>
                        <div className="flex items-baseline justify-between gap-3 mb-1.5">
                          <span className="text-sm font-medium text-ink truncate">{b.name}{b.isActive ? "" : " (archived)"}</span>
                          <span className="text-sm text-muted whitespace-nowrap">
                            <span className="font-semibold text-ink">{remaining}</span> / {total} days
                          </span>
                        </div>
                        <div
                          className="h-2 rounded-full bg-page overflow-hidden"
                          role="progressbar"
                          aria-label={`${b.name} remaining`}
                          aria-valuenow={pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
              {canAdjust && balancesToShow.some((b) => b.isActive) && (
                <div className="mt-5 pt-5 border-t border-line">
                  <AdjustLeave
                    orgSlug={orgSlug}
                    employeeId={employee.id}
                    types={balancesToShow.filter((b) => b.isActive).map((b) => ({ id: b.leaveTypeId, name: b.name }))}
                  />
                </div>
              )}
            </Card>
          )}

          {canSeePrivate && (
            <Card title="Recent leave requests">
              {requests.length === 0 ? (
                <p className="text-sm text-muted">No leave requests yet.</p>
              ) : (
                <ul className="-my-3 divide-y divide-line">
                  {requests.map((r) => (
                    <li key={r.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink truncate">{r.leaveType.name}</p>
                        <p className="text-xs text-muted mt-0.5">
                          {format(new Date(r.fromDate), "d MMM")} – {format(new Date(r.toDate), "d MMM yyyy")} · {r.days} day{r.days === 1 ? "" : "s"}
                        </p>
                      </div>
                      <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset whitespace-nowrap", STATUS_CLS[r.status] ?? STATUS_CLS.PENDING)}>
                        {pretty(r.status)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {employee.directReports.length > 0 && (
            <Card title="Direct reports" note={`${employee.directReports.length} ${employee.directReports.length === 1 ? "person" : "people"}`}>
              <ul className="-my-1.5 space-y-1">
                {employee.directReports.map((report) => (
                  <li key={report.id}>
                    <Link
                      href={`/${orgSlug}/people/${report.id}`}
                      className="flex items-center gap-3 -mx-2 px-2 py-2 rounded-lg hover:bg-page transition-colors"
                    >
                      <span className="h-9 w-9 rounded-full bg-brand-tint text-brand flex items-center justify-center text-xs font-bold flex-shrink-0">
                        {report.firstName[0]}{report.lastName[0]}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-ink truncate">{report.firstName} {report.lastName}</span>
                        {report.designation && <span className="block text-xs text-muted truncate">{report.designation}</span>}
                      </span>
                      <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
