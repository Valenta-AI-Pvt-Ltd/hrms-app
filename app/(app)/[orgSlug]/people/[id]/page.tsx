import { getDisplay } from "@/lib/preferences"
import { notFound } from "next/navigation"
import { requireActor } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import Link from "next/link"
import {
  Mail, Phone, Building2, Calendar, User, Award, MapPin, Briefcase, Clock, Globe, Layers, Lock,
  CalendarOff, Timer, CalendarCheck, Hourglass, ChevronRight, KeyRound, Pencil, IdCard, FileText,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { InviteButton } from "@/components/people/invite-button"
import { LeaverActions } from "@/components/people/leaver-actions"
import { getOrgSettings } from "@/lib/settings"
import { orgToday, orgWeekStart } from "@/lib/dates"
import { balancesFor, entitled } from "@/lib/leave-balances"
import { AdjustLeave } from "@/components/people/adjust-leave"
import { PhotoMenu } from "@/components/people/photo-menu"
import { ProfileScoreCard } from "@/components/people/profile-score"
import { WaitingForHr } from "@/components/people/profile-requests"
import { waitingRequest } from "@/server/profile-requests"
import { PaymentView } from "@/components/people/payment"
import { maskedPayment } from "@/server/payment-details"
import { Documents } from "@/components/people/documents"
import { documentRows } from "@/server/documents"
import { RelatedForms } from "@/components/people/related-forms"
import { entryRows } from "@/server/related-forms"
import { storageReady } from "@/lib/storage"
import { CoverMenu } from "@/components/home/cover-menu"
import { profileScore } from "@/lib/profile-score"
import { ProfileList } from "@/components/people/profile-lists"
import { ageOn, fieldsOf, PROFILE_FIELDS, type ProfileSection } from "@/lib/profile-fields"
import { listRows, profileValues } from "@/server/profile-details"
import { weekTotals } from "@/server/work-totals"
import { duration } from "@/lib/time-log"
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
function Field({ icon: Icon, label, value, wide }: { icon: IconType; label: string; value?: string | null; wide?: boolean }) {
  return (
    <div className={cn("flex items-start gap-3 min-w-0", wide && "sm:col-span-2")}>
      <span className="h-9 w-9 rounded-lg bg-page text-muted flex items-center justify-center flex-shrink-0">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-muted">{label}</dt>
        <dd className={cn("text-[15px] break-words whitespace-pre-line", value ? "font-medium text-ink" : "text-gray-400")}>
          {value || "Not added"}
        </dd>
      </div>
    </div>
  )
}

/** Ring and chip colours for leave types, used in turn */
const LEAVE_TONES = [
  { ring: "stroke-brand", chip: "bg-brand-tint text-brand" },
  { ring: "stroke-emerald-500", chip: "bg-emerald-50 text-emerald-700" },
  { ring: "stroke-amber-500", chip: "bg-amber-50 text-amber-700" },
  { ring: "stroke-violet-500", chip: "bg-violet-50 text-violet-700" },
]

function Card({
  title,
  note,
  action,
  children,
  className,
  id,
}: {
  id?: string
  title: string
  note?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section id={id} className={cn("scroll-mt-20 bg-white border border-line rounded-2xl", className)}>
      <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-line">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink before:h-4 before:w-1 before:rounded-full before:bg-brand before:content-['']">{title}</h2>
          {note && <p className="text-xs text-muted mt-0.5">{note}</p>}
        </div>
        {action}
      </div>
      <div className="flex-1 px-5 sm:px-6 py-5">{children}</div>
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

  const { timezone, currency } = await getOrgSettings(actor.orgId)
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
  const hasPassword = canInvite && (await unscopedPrisma.user.count({ where: { id: employee.userId, passwordHash: { not: null } } })) > 0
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
    ? (await weekTotals(actor.orgId, employee.id, [thisMonday]))[0]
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
  const avatarCls = "h-24 w-24 sm:h-28 sm:w-28 rounded-3xl bg-brand text-white text-3xl font-bold ring-4 ring-white shadow-lg shadow-ink/10"
  const fullName = `${employee.firstName} ${employee.lastName}`
  const employmentType = employee.employeeTypeLabel ?? pretty(employee.employmentType)
  const show = await getDisplay()
  const fmtDate = (d: Date | null) => (d ? show.day(d) : null)

  // The extra details: HR and the person see all, their manager some, colleagues none.
  // Only what may be seen is loaded.
  const visible = PROFILE_FIELDS.filter((f) => canSeePersonal || (canSeePrivate && f.team))
  const [details, jobs, education, dependents] = await Promise.all([
    profileValues(unscopedPrisma, actor.orgId, employee.id, visible.map((f) => f.key)),
    canSeePrivate ? listRows(unscopedPrisma, actor.orgId, employee.id, "workExperience") : [],
    canSeePrivate ? listRows(unscopedPrisma, actor.orgId, employee.id, "education") : [],
    canSeePersonal ? listRows(unscopedPrisma, actor.orgId, employee.id, "dependents") : [],
  ])
  const buddy = details.buddyId
    ? await unscopedPrisma.employee.findFirst({ where: { id: details.buddyId, orgId: actor.orgId }, select: { firstName: true, lastName: true } })
    : null
  const extra = (section: ProfileSection) =>
    fieldsOf(section)
      .filter((f) => visible.includes(f) && !(f.hideEmpty && !details[f.key]))
      .map((f) => {
        const raw = details[f.key]
        const value = f.type === "employee" ? (buddy ? `${buddy.firstName} ${buddy.lastName}` : null) : f.type === "date" && raw ? show.day(raw) : raw
        const icon = f.type === "date" ? Calendar : f.type === "phone" ? Phone : f.type === "employee" ? User : f.key.endsWith("Address") ? MapPin : FileText
        return <Field key={f.key} icon={icon} label={f.label} value={value} wide={f.type === "long"} />
      })
  const employmentDates = extra("dates")

  const payment = canSeePersonal ? await maskedPayment(unscopedPrisma, actor.orgId, employee.id) : null // last 4 only
  const documents = canSeePersonal ? await documentRows(actor.orgId, employee.id) : []
  const entries = canSeePersonal ? await entryRows(actor.orgId, employee.id) : []
  const canUpload = canSeePersonal && (await storageReady())
  const waiting = canSeePersonal ? await waitingRequest(unscopedPrisma, actor.orgId, employee.id) : null
  const score = canSeePersonal ? profileScore({ ...employee, photo: employee.user.image }, details, education.length) : null

  const stats = [
    { label: "Leave left", value: String(leaveLeft), sub: "days this year", icon: CalendarOff, tone: "bg-emerald-50 text-emerald-700" },
    { label: "Hours this week", value: duration(sheet?.minutes ?? 0), sub: "of 40 scheduled", icon: Timer, tone: "bg-brand-tint text-brand" },
    { label: "Present", value: String(presentDays), sub: "days this month", icon: CalendarCheck, tone: "bg-violet-50 text-violet-700" },
    { label: "Tenure", value: tenure(employee.joinDate, today), sub: "with the company", icon: Hourglass, tone: "bg-amber-50 text-amber-700" },
  ]

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <section className="overflow-hidden rounded-3xl border border-line bg-white">
        {/* The same cover as on Home */}
        <div className="relative flex h-28 items-start justify-end overflow-hidden bg-ink p-4 sm:h-36">
          <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute -bottom-32 -right-12 h-80 w-80 text-brand-light/15 motion-safe:animate-float">
            <circle cx="100" cy="100" r="60" fill="none" stroke="currentColor" strokeWidth="1" />
            <circle cx="100" cy="100" r="85" fill="none" stroke="currentColor" strokeWidth="1" />
          </svg>
          {canSeePersonal && <span className="relative"><CoverMenu base={`/${orgSlug}`} employeeId={employee.id} isSelf={isSelf} /></span>}
        </div>
        <div className="px-5 pb-5 sm:px-7 sm:pb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-5">
            <div className="-mt-12 w-fit sm:-mt-14">
              {isSelf ? (
                <PhotoMenu orgSlug={orgSlug} code={employee.employeeCode} name={fullName} initials={initials} image={employee.user.image} avatarClassName={avatarCls} />
              ) : (
                <Avatar name={fullName} initials={initials} image={employee.user.image} className={avatarCls} />
              )}
            </div>

            <div className="min-w-0 flex-1 sm:pb-1">
              <h1 className="flex flex-wrap items-center gap-2 break-words text-xl font-semibold leading-tight text-ink sm:text-2xl">
                {fullName}
                {isSelf && <span className="rounded-full bg-brand-tint px-2.5 py-0.5 text-xs font-semibold text-brand">You</span>}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                <span className="inline-flex items-center gap-1.5"><Award className="h-4 w-4" aria-hidden />{employee.designation ?? "No designation"}</span>
                <span className="inline-flex items-center gap-1.5"><Building2 className="h-4 w-4" aria-hidden />{employee.department?.name ?? "No department"}</span>
              </p>
            </div>

            {(canSeePrivate || canEdit) && (
              <div className="flex flex-shrink-0 items-center gap-2 sm:pb-1">
                {canSeePrivate && (
                  <a href={`mailto:${employee.user.email}`} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold text-ink hover:border-brand hover:text-brand sm:flex-none">
                    <Mail className="h-4 w-4" aria-hidden /> Email
                  </a>
                )}
                {canEdit && (
                  <Link href={`/${orgSlug}/people/${employee.id}/edit`} aria-label={isSelf ? "Edit my details" : `Edit ${fullName}`} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark sm:flex-none">
                    <Pencil className="h-4 w-4" aria-hidden /> {isSelf ? "Edit profile" : "Edit"}
                  </Link>
                )}
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-page px-2.5 py-1 text-xs font-semibold text-ink ring-1 ring-inset ring-line">
              <IdCard className="h-3.5 w-3.5 text-muted" aria-hidden />{employee.employeeCode}
            </span>
            <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset", EMPLOYEE_STATUS_CLS[employee.status] ?? EMPLOYEE_STATUS_CLS.ON_HOLD)}>
              <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />{pretty(employee.status)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand">
              <Briefcase className="h-3.5 w-3.5" aria-hidden />{employmentType}
            </span>
            {employee.employeeRole && <span className="rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand">{employee.employeeRole}</span>}
          </div>

          {/* Quick facts */}
          <dl className="mt-5 grid grid-cols-2 gap-2.5 border-t border-line pt-5 lg:grid-cols-4">
            {[
              { icon: User, label: "Reports to", value: employee.manager ? `${employee.manager.firstName} ${employee.manager.lastName}` : null, href: employee.manager ? `/${orgSlug}/people/${employee.manager.id}` : null },
              { icon: MapPin, label: "Location", value: employee.location?.name ?? employee.workLocation, href: null },
              { icon: Calendar, label: "Joined", value: fmtDate(employee.joinDate), href: null },
              canSeePrivate ? { icon: Mail, label: "Work email", value: employee.user.email, href: null } : { icon: Globe, label: "Work mode", value: employee.workMode, href: null },
            ].map(({ icon: Icon, label, value, href }) => (
              <div key={label} className="flex min-w-0 items-center gap-2.5 rounded-xl bg-page/60 px-3 py-2.5">
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-white text-muted ring-1 ring-line" aria-hidden><Icon className="h-4 w-4" /></span>
                <div className="min-w-0">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</dt>
                  <dd className="truncate text-sm font-medium text-ink" title={value ?? undefined}>
                    {value ? (href ? <Link href={href} className="hover:text-brand hover:underline">{value}</Link> : value) : <span className="text-gray-400">Not added</span>}
                  </dd>
                </div>
              </div>
            ))}
          </dl>

          {employee.aboutMe && (
            <p className="mt-4 whitespace-pre-line rounded-xl border-l-4 border-brand-light bg-page/40 px-4 py-3 text-[15px] leading-relaxed text-muted">
              {employee.aboutMe}
            </p>
          )}
        </div>
      </section>

      {waiting && <WaitingForHr orgSlug={orgSlug} labels={waiting.labels} isSelf={isSelf} />}

      {score && <ProfileScoreCard score={score} splitByWho={!isHr} />}

      {/* Key numbers */}
      {canSeePrivate && (
        <section aria-label="Key numbers" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {stats.map(({ label, value, sub, icon: Icon, tone }) => (
            <div key={label} className="rounded-2xl border border-line bg-white p-4 sm:p-5">
              <div className="flex items-center gap-2.5">
                <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl", tone)}>
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <span className="text-sm text-muted">{label}</span>
              </div>
              <p className="mt-2 text-[26px] sm:text-[30px] font-semibold text-ink leading-none tabular-nums">{value}</p>
              <p className="mt-1.5 text-xs text-muted">{sub}</p>
            </div>
          ))}
        </section>
      )}

      {/* Leave, side by side */}
      {canSeePrivate && (
        <div className="grid items-stretch gap-5 sm:gap-6 xl:grid-cols-2">
          <Card id="leave" title="Leave balances" note={`${year} · days left`} className="flex flex-col" action={isSelf ? <Link href={`/${orgSlug}/leave`} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-brand hover:bg-brand-tint">Apply <ChevronRight className="h-4 w-4" aria-hidden /></Link> : undefined}>
            {balancesToShow.length === 0 ? (
              <p className="text-sm text-muted">No leave types are set up yet.</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {balancesToShow.map((b, i) => {
                  const total = entitled(b)
                  const remaining = total - b.used
                  const pct = total > 0 ? Math.min(100, Math.max(0, Math.round((remaining / total) * 100))) : 0
                  const tone = LEAVE_TONES[i % LEAVE_TONES.length]
                  return (
                    <li key={b.id} className="flex items-center gap-3.5 rounded-xl bg-page/60 p-3.5">
                      <span className="relative flex h-14 w-14 flex-shrink-0 items-center justify-center">
                        <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
                          <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3.5" className="stroke-white" />
                          <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3.5" strokeLinecap="round" pathLength={100} strokeDasharray={`${pct} 100`} className={tone.ring} />
                        </svg>
                        <span className="text-sm font-bold text-ink">{remaining}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">{b.name}{b.isActive ? "" : " (archived)"}</p>
                        <p className="mt-0.5 text-xs text-muted">{remaining} of {total} days left</p>
                        <p className={cn("mt-1.5 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold", tone.chip)}>{b.used} used</p>
                      </div>
                      <span className="sr-only" role="progressbar" aria-label={`${b.name} remaining`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} />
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

          <Card title="Recent leave requests" note={requests.length ? `Last ${requests.length} ${requests.length === 1 ? "request" : "requests"}` : undefined} className="flex flex-col" action={isSelf ? <Link href={`/${orgSlug}/leave`} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-brand hover:bg-brand-tint">View all <ChevronRight className="h-4 w-4" aria-hidden /></Link> : undefined}>
            {requests.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line py-8 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-page text-muted"><CalendarOff className="h-5 w-5" aria-hidden /></span>
                <p className="text-sm text-muted">No leave requests yet.</p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {requests.map((r) => (
                  <li key={r.id} className="flex items-center gap-3.5 rounded-xl border border-line p-3 transition-colors hover:bg-page/50">
                    <span className="flex h-12 w-12 flex-shrink-0 flex-col items-center justify-center rounded-xl bg-ink text-white">
                      <span className="text-base font-bold leading-none">{r.fromDate.getUTCDate()}</span>
                      <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-light">{r.fromDate.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{r.leaveType.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                        <Calendar className="h-3.5 w-3.5" aria-hidden />{show.range(r.fromDate, r.toDate)}
                        <span aria-hidden>·</span>{r.days} day{r.days === 1 ? "" : "s"}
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
        </div>
      )}

      <div className="space-y-5 sm:space-y-6">
          <Card title="Basic info">
            <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              <Field icon={IdCard} label="Employee ID" value={employee.employeeCode} />
              <Field icon={User} label="Employee status" value={pretty(employee.status)} />
              {canSeePrivate && <Field icon={Mail} label="Work email" value={employee.user.email} />}
              {canSeePrivate && <Field icon={Phone} label="Phone" value={employee.phone} />}
            </dl>
          </Card>

          {canSeePrivate && (
            <Card title="Skill matrix">
              <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{extra("skills")}</dl>
            </Card>
          )}

          <Card title="Work">
            <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              <Field icon={Award} label="Designation" value={employee.designation} />
              <Field icon={User} label="Role" value={employee.employeeRole} />
              <Field icon={Building2} label="Department" value={employee.department?.name} />
              <Field icon={User} label="Reports to" value={employee.manager ? `${employee.manager.firstName} ${employee.manager.lastName}` : null} />
              <Field icon={Briefcase} label="Employment type" value={employmentType} />
              <Field icon={Calendar} label="Date of joining" value={fmtDate(employee.joinDate)} />
              <Field icon={MapPin} label="Location" value={employee.location?.name} />
              <Field icon={MapPin} label="Work location" value={employee.workLocation} />
              <Field icon={Building2} label="Company" value={employee.companyName} />
              <Field icon={Globe} label="Work mode" value={employee.workMode} />
              <Field icon={Clock} label="Shift timings" value={employee.shiftTimings} />
              <Field icon={Layers} label="Service line" value={employee.serviceLine} />
              <Field icon={Globe} label="Service region" value={employee.serviceRegion} />
              {canSeePrivate && <Field icon={Award} label="Level" value={employee.grade} />}
              {extra("work")}
            </dl>
          </Card>

          {employmentDates.length > 0 && (
            <Card title="Employment dates" note="Visible to HR and the person only">
              <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{employmentDates}</dl>
            </Card>
          )}

          {canSeePersonal && (
            <Card title="Personal" note="Visible to HR and the person only">
              <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                <Field icon={Mail} label="Personal email" value={employee.personalEmail} />
                <Field icon={Calendar} label="Date of birth" value={employee.dateOfBirth ? `${fmtDate(employee.dateOfBirth)} (age ${ageOn(employee.dateOfBirth, today)})` : null} />
                <Field icon={User} label="Gender" value={employee.gender} />
                <Field icon={Lock} label="Marital status" value={employee.maritalStatus} />
                {extra("personal")}
              </dl>
            </Card>
          )}

          {canSeePrivate && (
            <>
              <Card title="Summary">
                <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{extra("summary")}</dl>
              </Card>
              <Card title="Work experience">
                <ProfileList name="workExperience" rows={jobs} />
              </Card>
              <Card title="Education">
                <ProfileList name="education" rows={education} />
              </Card>
            </>
          )}

          {canSeePersonal && (
            <Card title="Dependents" note="Visible to HR and the person only">
              <ProfileList name="dependents" rows={dependents} />
            </Card>
          )}

          {payment && (
            <Card title="Payment details" note="Visible to HR and the person only">
              <PaymentView orgSlug={orgSlug} employeeId={employee.id} {...payment} />
            </Card>
          )}

          {canSeePersonal && (
            <Card title="Documents" note="Visible to HR and the person only. PDF, JPG, PNG or Word, up to 10 MB each.">
              <Documents orgSlug={orgSlug} employeeId={employee.id} rows={documents} canUpload={canUpload} canDelete={isHr} />
            </Card>
          )}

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
              <InviteButton orgSlug={orgSlug} employeeId={employee.id} hasPassword={hasPassword} />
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

      {/* Related forms */}
      {canSeePersonal && (
        <Card title="Related forms" note="Visible to HR and the person only">
          <RelatedForms
            orgSlug={orgSlug}
            employeeId={employee.id}
            rows={entries}
            documents={documents}
            isHr={isHr}
            isSelf={isSelf}
            canUpload={canUpload}
            currency={currency}
          />
        </Card>
      )}
    </div>
  )
}
