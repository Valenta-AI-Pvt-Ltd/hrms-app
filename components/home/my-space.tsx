import Link from "next/link"
import {
  ArrowRight,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileClock,
  Globe2,
  GraduationCap,
  Inbox,
  Mail,
  MapPin,
  Moon,
  Network,
  Palmtree,
  Sheet,
  Smartphone,
  Sun,
  Sunset,
  Timer,
  UserCog,
  type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { AttentionItem, HomeToday } from "@/server/home"
import type { MySpace, SpaceDay, SpacePerson } from "@/server/my-space"
import { clockLabel } from "@/lib/shift"
import { TodayCelebrations } from "./home-blocks"
import { STATUS_TEXT } from "./status"

export type { SpaceTab } from "./space-tab-list"

const initialsOf = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { ...o, timeZone: "UTC" })
const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`

const card = "rounded-xl border border-line bg-white"

/* ---------------- Left column ---------------- */

function PersonRow({ p, base }: { p: SpacePerson; base: string }) {
  const st = STATUS_TEXT[p.status]
  return (
    <Link href={`${base}/people/${p.id}`} className="group flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-page">
      <span className="relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-brand-tint text-xs font-semibold text-brand" aria-hidden>
        {initialsOf(p.name)}
        <span className={cn("absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white", st.dot)} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-ink">
          <span className="text-muted">{p.code} · </span>
          <span className="font-semibold group-hover:text-brand">{p.name}</span>
        </span>
        <span className={cn("block text-xs font-medium", st.text)}>{st.label}</span>
      </span>
    </Link>
  )
}

export function ReportingTo({ manager, base }: { manager: SpacePerson | null; base: string }) {
  return (
    <section aria-labelledby="rt-heading" className={cn(card, "p-3")}>
      <h2 id="rt-heading" className="px-2 pb-1 pt-1 text-xs font-semibold uppercase tracking-wider text-muted">Reporting to</h2>
      {manager ? <PersonRow p={manager} base={base} /> : <p className="px-2 py-2 text-sm text-muted">No manager set yet.</p>}
    </section>
  )
}

export function DepartmentMembers({ members, count, department, departmentId, base }: { members: SpacePerson[]; count: number; department: string | null; departmentId: string | null; base: string }) {
  if (!department) return null
  return (
    <section aria-labelledby="dm-heading" className={cn(card, "p-3")}>
      <div className="flex items-center justify-between px-2 pb-1 pt-1">
        <h2 id="dm-heading" className="text-xs font-semibold uppercase tracking-wider text-muted">Department members</h2>
        <span className="text-xs text-muted tabular-nums">{count}</span>
      </div>
      <p className="px-2 pb-1 text-sm font-semibold text-ink">{department}</p>
      {members.length === 0 ? (
        <p className="px-2 py-2 text-sm text-muted">Nobody else in this department yet.</p>
      ) : (
        <ul>
          {members.map((m) => (
            <li key={m.id}><PersonRow p={m} base={base} /></li>
          ))}
        </ul>
      )}
      {count > members.length && departmentId && (
        <Link href={`${base}/people/directory?department=${departmentId}`} className="mt-1 flex items-center gap-1 px-2 py-1.5 text-sm font-semibold text-brand hover:text-brand-dark">
          +{count - members.length} more <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      )}
    </section>
  )
}

/* ---------------- Activities ---------------- */

const ATTENTION_ICON: Record<string, LucideIcon> = {
  timesheet_due: Sheet,
  leave_sent_back: CalendarDays,
  timesheet_sent_back: Sheet,
  ticket_updates: Inbox,
  leave_approvals: CalendarCheck,
  timesheet_approvals: FileClock,
  stale_invites: Mail,
  no_manager: UserCog,
  unassigned_tickets: Inbox,
}

/** One activity: icon tile on the left, content on the right. */
function Activity({ icon: Icon, tone = "bg-brand-tint text-brand", children }: { icon: LucideIcon; tone?: string; children: React.ReactNode }) {
  return (
    <section className={cn(card, "flex gap-4 p-5")}>
      <span className={cn("flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl", tone)} aria-hidden>
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  )
}

const DAY_WORD: Record<SpaceDay["kind"], { word: (d: SpaceDay) => string; cls: string; dot: string }> = {
  worked: { word: (d) => (d.mode === "wfh" ? "Work from home" : "In the office"), cls: "text-emerald-700", dot: "bg-emerald-500" },
  off: { word: (d) => d.label ?? "Weekend", cls: "text-amber-700", dot: "bg-amber-400" },
  leave: { word: () => "On leave", cls: "text-amber-700", dot: "bg-amber-400" },
  missed: { word: () => "Absent", cls: "text-red-600", dot: "bg-red-500" },
  today: { word: () => "Yet to check in", cls: "text-green-700", dot: "bg-green-700" },
  future: { word: () => "", cls: "text-muted", dot: "bg-gray-300" },
}

export function ActivitiesTab({
  greeting,
  name,
  orgName,
  hour,
  attention,
  space,
  today,
  base,
}: {
  greeting: string
  name: string
  orgName: string
  hour: number
  attention: AttentionItem[]
  space: MySpace | null
  today: HomeToday | null
  base: string
}) {
  const SkyIcon = hour < 17 ? Sun : hour < 20 ? Sunset : Moon
  const week = space?.week ?? []
  const shift = space?.shift
  const sheetOpen = space && space.timesheet?.status !== "submitted" && space.timesheet?.status !== "approved"
  const sheetHours = space?.timesheet?.hours ?? 0
  const todayIso = week.find((d) => d.kind === "today")?.date ?? week.find((d) => d.checkIn && !d.checkOut)?.date

  return (
    <div className="space-y-4">
      {/* Greeting */}
      <section className={cn(card, "relative flex items-center gap-4 overflow-hidden p-5")}>
        <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-xl border border-line bg-white text-lg font-bold tracking-tight text-ink" aria-hidden>
          {orgName.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-ink">{greeting}, <span className="font-medium">{name}</span></p>
          <p className="text-sm text-muted">Have a productive day!</p>
        </div>
        <span className="relative hidden h-16 w-16 flex-shrink-0 items-center justify-center sm:flex" aria-hidden>
          <span className={cn("absolute inset-0 rounded-full", hour < 20 ? "bg-amber-100" : "bg-brand-tint")} />
          <span className={cn("absolute inset-2.5 rounded-full", hour < 20 ? "bg-amber-300" : "bg-brand-light")} />
          <SkyIcon className={cn("relative h-6 w-6", hour < 20 ? "text-white" : "text-white")} />
        </span>
      </section>

      {/* To-dos */}
      {attention.map((a) => {
        const AIcon = ATTENTION_ICON[a.kind] ?? Inbox
        return (
          <Activity key={a.kind} icon={AIcon}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-ink">{a.label}</p>
                <p className="text-sm text-muted">{a.count} waiting for you</p>
              </div>
              <Link href={a.href} className="inline-flex h-9 flex-shrink-0 items-center gap-1.5 self-start rounded-lg border border-brand px-3.5 text-sm font-semibold text-brand hover:bg-brand-tint sm:self-auto">
                Open <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </Activity>
        )
      })}

      {/* Courses */}
      {space?.courses.map((c) => {
        const pct = Math.max(0, Math.min(100, c.progress))
        return (
          <Activity key={c.id} icon={GraduationCap}>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_12rem_auto] md:items-center md:gap-6">
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-ink">{c.title}</p>
                <p className="text-sm text-muted">
                  {pct > 0 ? "Pick up where you left off" : "Begin the course you have been enrolled in"}
                  {c.due && <> · due {fmt(c.due, { day: "2-digit", month: "short" })}</>}
                </p>
              </div>
              <div>
                <p className="text-sm font-medium text-ink tabular-nums">{pct}% completed</p>
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
                  <span className="block h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                </span>
              </div>
              <Link
                href={c.url || `${base}/learning`}
                target={c.url ? "_blank" : undefined}
                rel={c.url ? "noopener noreferrer" : undefined}
                className="inline-flex h-9 items-center justify-center self-start rounded-lg border border-brand px-3.5 text-sm font-semibold text-brand hover:bg-brand-tint md:self-auto"
              >
                {pct > 0 ? "Continue" : "View course"}
              </Link>
            </div>
          </Activity>
        )
      })}

      {/* Work schedule */}
      {week.length === 7 && shift && (
        <Activity icon={CalendarClock}>
          <p className="text-[15px] font-semibold text-ink">Work schedule</p>
          <p className="text-sm text-muted">
            {fmt(week[0].date, { day: "2-digit", month: "short", year: "numeric" })} – {fmt(week[6].date, { day: "2-digit", month: "short", year: "numeric" })}
          </p>

          <div className="mt-4 overflow-x-auto">
            <div className="min-w-[560px]">
              <div className="rounded-lg border-l-[3px] border-brand bg-page px-3.5 py-2">
                <p className="text-sm font-semibold text-ink">Shift {clockLabel(shift.start)} – {clockLabel(shift.end)}</p>
                <p className="text-xs text-muted">Monday to Sunday, apart from weekends and holidays</p>
              </div>
              <ol className="relative mt-4 grid grid-cols-7">
                <span className="absolute left-0 right-0 top-[5px] h-px bg-line" aria-hidden />
                {week.map((d) => {
                  const w = DAY_WORD[d.kind]
                  const isToday = d.date === todayIso
                  return (
                    <li key={d.date} className="relative pr-2">
                      <span className={cn("relative block h-[11px] w-[11px] rounded-full ring-4 ring-white", isToday ? "bg-brand" : w.dot)} aria-hidden />
                      <p className="mt-3 text-sm text-muted">
                        {fmt(d.date, { weekday: "short" })}{" "}
                        <span className={cn("ml-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1 text-sm font-semibold tabular-nums", isToday ? "bg-brand text-white" : "text-ink")}>
                          {Number(d.date.slice(8))}
                        </span>
                      </p>
                      {w.word(d) && <p className={cn("mt-1 text-xs font-medium", w.cls)}>{w.word(d)}</p>}
                      {d.hours != null && <p className="text-xs text-ink tabular-nums">{hhmm(d.hours)} hrs</p>}
                      {d.kind === "worked" && d.hours == null && <p className="text-xs text-emerald-700">Working now</p>}
                    </li>
                  )
                })}
              </ol>
            </div>
          </div>
        </Activity>
      )}

      {/* Holidays */}
      {space && space.holidays.length > 0 && (
        <Activity icon={Palmtree} tone="bg-sky-50 text-sky-600">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[15px] font-semibold text-ink">Upcoming holidays</p>
            <Link href={`${base}/attendance?view=calendar`} className="text-sm font-semibold text-brand hover:text-brand-dark">View all</Link>
          </div>
          <ul className="mt-3 flex flex-wrap gap-2.5">
            {space.holidays.map((h) => (
              <li key={h.id} className="rounded-lg border border-line border-l-[3px] border-l-sky-400 bg-white px-3.5 py-2">
                <p className="text-sm font-semibold text-ink">
                  {h.name}
                  {h.optional && <span className="ml-1.5 rounded bg-page px-1.5 py-0.5 text-[10px] font-semibold text-muted">Optional</span>}
                </p>
                <p className="text-xs text-muted">{fmt(h.date, { day: "2-digit", month: "short", year: "numeric" })}, {fmt(h.date, { weekday: "long" })}</p>
              </li>
            ))}
          </ul>
        </Activity>
      )}

      {/* Timesheet */}
      {sheetOpen && week.length === 7 && (
        <Activity icon={Timer} tone="bg-amber-50 text-amber-600">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[15px] font-semibold text-ink">Submit your timesheet</p>
              <p className="text-sm text-muted">Week of {fmt(week[0].date, { day: "2-digit", month: "short", year: "numeric" })}</p>
            </div>
            <div className="flex items-center gap-6">
              <div>
                <p className="text-xs text-muted">Total hours</p>
                <p className="text-sm font-semibold text-ink tabular-nums">
                  {Math.floor(sheetHours)} hrs, {Math.round((sheetHours % 1) * 60)} mins
                </p>
              </div>
              <Link href={`${base}/timesheets`} className="inline-flex h-9 items-center rounded-lg bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark">
                Open timesheet
              </Link>
            </div>
          </div>
        </Activity>
      )}

      {attention.length === 0 && (space?.courses.length ?? 0) === 0 && (
        <Activity icon={CheckCircle2} tone="bg-emerald-50 text-emerald-600">
          <p className="text-[15px] font-semibold text-ink">You&apos;re all caught up</p>
          <p className="text-sm text-muted">Approvals, courses and anything sent back to you will show here.</p>
        </Activity>
      )}

      {today && <section className={card}><TodayCelebrations today={today} base={base} /></section>}
    </div>
  )
}

/* ---------------- Profile ---------------- */

export function ProfileTab({ me, shift, base }: { me: MySpace["me"]; shift: MySpace["shift"]; base: string }) {
  const rows: { icon: LucideIcon; label: string; value: string | null }[] = [
    { icon: MapPin, label: "Location", value: me.location },
    { icon: Network, label: "Department", value: me.department },
    { icon: Clock, label: "Shift", value: `${clockLabel(shift.start)} – ${clockLabel(shift.end)}` },
    { icon: Building2, label: "Current work location", value: me.workLocation },
    { icon: Briefcase, label: "Work mode", value: me.workMode },
    { icon: Mail, label: "Email", value: me.email },
    { icon: Smartphone, label: "Phone", value: me.phone },
    { icon: Globe2, label: "Personal email", value: me.personalEmail },
    { icon: CalendarDays, label: "Joined", value: me.joinDate ? fmt(me.joinDate, { day: "2-digit", month: "short", year: "numeric" }) : null },
  ].filter((r) => r.value)

  return (
    <div className="space-y-4">
      <section aria-label="Details" className={cn(card, "p-5")}>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 2xl:grid-cols-3">
          {rows.map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-start gap-3">
              <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-line text-muted" aria-hidden>
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="truncate text-sm font-medium text-ink">{value}</dd>
              </div>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="about-heading" className={cn(card, "p-5")}>
        <div className="flex items-center justify-between">
          <h3 id="about-heading" className="text-[15px] font-semibold text-ink">About me</h3>
          <Link href={`${base}/me`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-dark">
            Full profile <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted">{me.aboutMe || "Nothing here yet."}</p>
      </section>
    </div>
  )
}

/* ---------------- Leave ---------------- */

export function LeaveTab({ balances, base }: { balances: MySpace["balances"]; base: string }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">Your leave balances for this year.</p>
        <Link href={`${base}/leave`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark">
          Apply leave
        </Link>
      </div>
      {balances.length === 0 ? (
        <p className={cn(card, "p-6 text-sm text-muted")}>No leave types are set up yet.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {balances.map((b) => {
            const pct = b.entitled > 0 ? Math.min(100, (b.available / b.entitled) * 100) : 0
            const color = b.color || "#3A5A8C"
            return (
              <li key={b.id} className={cn(card, "p-4")}>
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-xs font-bold" style={{ backgroundColor: `${color}1a`, color }} aria-hidden>
                    {b.code.slice(0, 3)}
                  </span>
                  <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{b.name}</p>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <dt className="text-xs text-muted">Available</dt>
                    <dd className="text-lg font-semibold text-ink tabular-nums">{b.available} <span className="text-xs font-normal text-muted">{b.available === 1 ? "day" : "days"}</span></dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Booked</dt>
                    <dd className="text-lg font-semibold text-ink tabular-nums">{b.booked} <span className="text-xs font-normal text-muted">{b.booked === 1 ? "day" : "days"}</span></dd>
                  </div>
                </dl>
                <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
                  <span className="block h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/* ---------------- Attendance ---------------- */

export function AttendanceTab({ week, shift, base }: { week: SpaceDay[]; shift: MySpace["shift"]; base: string }) {
  const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : null)
  return (
    <section aria-labelledby="wk-heading" className={cn(card, "overflow-hidden")}>
      <div className="flex items-center justify-between border-b border-line bg-page/60 px-5 py-3">
        <h3 id="wk-heading" className="text-sm font-semibold text-ink">This week</h3>
        <Link href={`${base}/attendance`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-dark">
          Open attendance <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      <ul className="divide-y divide-line">
        {week.map((d) => {
          const isToday = d.kind === "today" || (d.kind === "worked" && !!d.checkIn && !d.checkOut)
          return (
            <li key={d.date} className={cn("grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-3 px-5 py-3 sm:grid-cols-[4.5rem_14rem_minmax(0,1fr)]", d.kind === "off" && "bg-page/60", isToday && "bg-brand-tint/40")}>
              <div className="text-center">
                <p className="text-xs text-muted">{fmt(d.date, { weekday: "short" })}</p>
                <p className={cn("mx-auto mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums", isToday ? "bg-brand text-white" : "text-ink")}>{Number(d.date.slice(8))}</p>
              </div>
              <div className="hidden rounded-lg border-l-[3px] border-brand bg-page px-3 py-2 sm:block">
                <p className="text-xs font-semibold text-ink">Shift</p>
                <p className="text-xs text-muted tabular-nums">{clockLabel(shift.start)} – {clockLabel(shift.end)}</p>
              </div>
              <div className="min-w-0 text-sm" suppressHydrationWarning>
                {d.checkIn ? (
                  <p className="text-ink">
                    <span className="font-semibold tabular-nums">{time(d.checkIn)}</span>
                    <span className="text-muted"> – </span>
                    <span className="font-semibold tabular-nums">{time(d.checkOut) ?? <span className="font-medium text-emerald-700">working</span>}</span>
                    {d.hours != null && <span className="ml-2 text-muted tabular-nums">· {hhmm(d.hours)} hrs</span>}
                    <span className={cn("ml-2 text-xs font-medium", d.mode === "wfh" ? "text-teal-700" : "text-emerald-700")}>{d.mode === "wfh" ? "Home" : "Office"}</span>
                  </p>
                ) : d.kind === "off" || d.kind === "leave" ? (
                  <p className={cn("font-medium", d.kind === "leave" ? "text-amber-700" : "text-muted")}>{d.label}</p>
                ) : d.kind === "missed" ? (
                  <p className="font-medium text-red-600">No check-in</p>
                ) : d.kind === "today" ? (
                  <p className="font-medium text-green-700">Yet to check in</p>
                ) : (
                  <p className="text-gray-400">—</p>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/* ---------------- Time ---------------- */

export function TimeTab({ timesheet, week, base }: { timesheet: MySpace["timesheet"]; week: SpaceDay[]; base: string }) {
  const attended = week.reduce((a, d) => a + (d.hours ?? 0), 0)
  const status = timesheet ? (timesheet.status === "approved" ? "Approved" : timesheet.status === "submitted" ? "Waiting for approval" : "Draft") : "Not started"
  const links = [
    { icon: Timer, title: "Time logs", text: "Start a timer or log time against a project.", href: `${base}/timesheets?tab=logs` },
    { icon: Sheet, title: "Timesheets", text: "Fill in this week's hours and send them for approval.", href: `${base}/timesheets` },
    { icon: Briefcase, title: "Jobs and projects", text: "See where your hours have gone.", href: `${base}/timesheets?tab=jobs` },
  ]
  return (
    <div className="space-y-4">
      <section aria-label="This week" className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
        {[
          { label: "Timesheet this week", value: status },
          { label: "Hours in timesheet", value: `${hhmm(timesheet?.hours ?? 0)} hrs` },
          { label: "Hours checked in", value: `${hhmm(attended)} hrs` },
        ].map((f) => (
          <div key={f.label} className="bg-white px-5 py-4">
            <span className="block text-lg font-semibold text-ink tabular-nums">{f.value}</span>
            <span className="text-sm text-muted">{f.label}</span>
          </div>
        ))}
      </section>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {links.map(({ icon: Icon, title, text, href }) => (
          <li key={title}>
            <Link href={href} className={cn(card, "group flex h-full flex-col p-5 hover:border-brand/40 hover:shadow-sm")}>
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden><Icon className="h-5 w-5" /></span>
              <span className="mt-3 text-sm font-semibold text-ink group-hover:text-brand">{title}</span>
              <span className="mt-0.5 text-sm text-muted">{text}</span>
              <span className="mt-auto pt-3 text-sm font-semibold text-brand">Open <ArrowRight className="inline h-4 w-4" aria-hidden /></span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">Hours checked in come from Attendance; timesheet hours are what you log per project.</p>
    </div>
  )
}
