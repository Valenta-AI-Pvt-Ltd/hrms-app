import { getDisplay } from "@/lib/preferences"
import Link from "next/link"
import {
  ArrowRight,
  Briefcase,
  Cake,
  PartyPopper,
  UserPlus,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  UserRoundPen,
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
  Network,
  Palmtree,
  Sheet,
  Smartphone,
  Timer,
  UserCog,
  type LucideIcon,
} from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"
import type { AttentionItem, HomeToday } from "@/server/home"
import type { MySpace, SpaceDay, SpacePerson } from "@/server/my-space"
import { clockLabel } from "@/lib/shift"
import { duration } from "@/lib/time-log"
import { STATUS_TEXT } from "./status"
import { LiveHours, WorkedBar } from "./live-day"
import { minutesIn } from "@/lib/day-minutes"

export type { SpaceTab } from "./space-tab-list"

const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`

const card = "rounded-2xl border border-brand-light/40 bg-white transition-shadow hover:shadow-[0_12px_32px_rgba(10,39,53,0.06)]"

/* ---------------- Left column ---------------- */

function PersonRow({ p, base }: { p: SpacePerson; base: string }) {
  const st = STATUS_TEXT[p.status]
  return (
    <Link href={`${base}/people/${p.id}`} className="group flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-brand-tint/50">
      <Avatar name={p.name} image={p.image} className="h-10 w-10 text-xs">
        <span className={cn("absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white", st.dot)} />
      </Avatar>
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
      <h2 id="rt-heading" className="px-2 pb-1 pt-1 text-xs font-semibold uppercase tracking-[0.12em] text-brand">Reporting to</h2>
      {manager ? <PersonRow p={manager} base={base} /> : <p className="px-2 py-2 text-sm text-muted">No manager set yet.</p>}
    </section>
  )
}

export function DepartmentMembers({ members, count, department, departmentId, base }: { members: SpacePerson[]; count: number; department: string | null; departmentId: string | null; base: string }) {
  if (!department) return null
  return (
    <section aria-labelledby="dm-heading" className={cn(card, "p-3")}>
      <div className="flex items-center justify-between px-2 pb-1 pt-1">
        <h2 id="dm-heading" className="text-xs font-semibold uppercase tracking-[0.12em] text-brand">Department members</h2>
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

/** Manager and department in one card: one heading per part, a thin line between them. */
export function MyTeam({ manager, members, count, department, departmentId, base }: { manager: SpacePerson | null; members: SpacePerson[]; count: number; department: string | null; departmentId: string | null; base: string }) {
  return (
    <section aria-label="My team" className={cn(card, "p-2")}>
      <div className="px-3 pb-1 pt-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-brand">Reporting to</h2>
      </div>
      {manager ? <PersonRow p={manager} base={base} /> : <p className="px-3 pb-3 pt-1 text-sm text-ink/60">No manager set yet.</p>}

      {department && (
        <>
          <div className="mx-3 my-2 h-px bg-brand-light/30" aria-hidden />
          <div className="flex items-center justify-between gap-2 px-3 pb-1 pt-1">
            <div className="min-w-0">
              <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-brand">My department</h2>
              <p className="mt-0.5 truncate text-sm font-semibold text-ink">{department}</p>
            </div>
            <span className="flex-shrink-0 rounded-full border border-brand-light/60 px-2 py-0.5 text-xs font-semibold text-brand tabular-nums" title={`${count} ${count === 1 ? "person" : "people"}`}>{count}</span>
          </div>
          {members.length === 0 ? (
            <p className="px-3 pb-3 pt-1 text-sm text-ink/60">Nobody else in this department yet.</p>
          ) : (
            <ul className="pb-1">
              {members.map((m) => (
                <li key={m.id}><PersonRow p={m} base={base} /></li>
              ))}
            </ul>
          )}
          {count > members.length && departmentId && (
            <Link href={`${base}/people/directory?department=${departmentId}`} className="mx-1 mb-1 flex items-center gap-1 rounded-xl px-2 py-2 text-sm font-semibold text-brand transition-colors hover:bg-brand-tint/50">
              See all {count} <ChevronRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
        </>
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
  profile_approvals: UserRoundPen,
  form_approvals: ClipboardCheck,
  timesheet_approvals: FileClock,
  overdue_approvals: Timer,
  stale_invites: Mail,
  no_manager: UserCog,
  unassigned_tickets: Inbox,
}

/** One activity: icon tile on the left, content on the right. */
function Activity({ icon: Icon, tone = "border border-brand-light text-brand", children }: { icon: LucideIcon; tone?: string; children: React.ReactNode }) {
  return (
    <section className={cn(card, "flex gap-4 p-5")}>
      <span className={cn("flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl", tone)} aria-hidden>
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  )
}

/** How each day of the week looks: a tile, its word and its dot. Theme colours; red only for an absent day. */
/** Header used by the Home cards: icon tile, title, a short line under it, and an optional action on the right. */
function CardHead({ icon: Icon, id, title, sub, action }: { icon: LucideIcon; id: string; title: string; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-brand-light text-brand" aria-hidden>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 id={id} className="text-[15px] font-semibold text-ink">{title}</h2>
          {sub && <p className="text-sm text-muted">{sub}</p>}
        </div>
      </div>
      {action}
    </div>
  )
}

const linkAction = "text-sm font-semibold text-brand hover:text-brand-dark"
const DAY_MS = 86_400_000

const DAY_WORD: Record<SpaceDay["kind"], { word: (d: SpaceDay) => string; tile: string; cls: string; dot: string }> = {
  worked: { word: (d) => (d.mode === "wfh" ? "From home" : "In office"), tile: "bg-brand-tint border-transparent", cls: "text-brand", dot: "bg-brand" },
  off: { word: (d) => d.label ?? "Weekend", tile: "bg-page border-transparent", cls: "text-muted", dot: "bg-ink/20" },
  leave: { word: () => "On leave", tile: "bg-amber-50 border-transparent", cls: "text-amber-700", dot: "bg-amber-400" },
  missed: { word: () => "Absent", tile: "bg-red-50/70 border-transparent", cls: "text-red-600", dot: "bg-red-500" },
  today: { word: () => "Not checked in", tile: "bg-ink border-ink text-white", cls: "text-brand-light", dot: "bg-brand-light" },
  future: { word: () => "Upcoming", tile: "bg-white border-line", cls: "text-muted", dot: "bg-ink/15" },
}

export async function ActivitiesTab({
  attention,
  space,
  today,
  base,
}: {
  attention: AttentionItem[]
  space: MySpace | null
  today: HomeToday | null
  base: string
}) {
  const show = await getDisplay()
  const week = space?.week ?? []
  const shift = space?.shift
  const toSend = space?.timesheet.toSend ?? []
  const todayIso = week.find((d) => d.kind === "today")?.date ?? week.find((d) => d.checkIn && !d.checkOut)?.date

  return (
    <div className="space-y-4">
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
                  {c.due && <> · due {show.day(c.due, { day: "2-digit", month: "short" })}</>}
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

      {/* Work schedule: this week as seven day tiles */}
      {week.length === 7 && shift && (() => {
        const worked = week.reduce((m, d) => m + (d.hours ?? 0), 0)
        const days = week.filter((d) => d.kind === "worked").length
        const absent = week.filter((d) => d.kind === "missed").length
        return (
          <section aria-labelledby="ws-heading" className={cn(card, "p-5")}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-brand-light text-brand" aria-hidden>
                  <CalendarClock className="h-5 w-5" />
                </span>
                <div>
                  <h2 id="ws-heading" className="text-[15px] font-semibold text-ink">Work schedule</h2>
                  <p className="text-sm text-muted">
                    {show.day(week[0].date, { day: "numeric", month: "short" })} – {show.day(week[6].date, { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-3 py-1.5 text-xs font-semibold text-ink">
                <Clock className="h-3.5 w-3.5 text-brand" aria-hidden />
                Shift {clockLabel(shift.start)} – {clockLabel(shift.end)}
              </span>
            </div>

            <ol className="mt-5 grid grid-cols-7 gap-1.5 sm:gap-2.5">
              {week.map((d) => {
                const w = DAY_WORD[d.kind]
                const isToday = d.date === todayIso
                const look = isToday ? DAY_WORD.today : w
                const word = isToday && d.kind === "worked" ? (d.hours == null ? "Working now" : w.word(d)) : w.word(d)
                return (
                  <li
                    key={d.date}
                    aria-current={isToday ? "date" : undefined}
                    className={cn("flex min-w-0 flex-col items-center rounded-xl border px-1 py-3 text-center sm:items-start sm:px-3 sm:text-left", look.tile)}
                  >
                    <span className={cn("text-[11px] font-semibold uppercase tracking-wider", isToday ? "text-brand-light" : "text-muted")}>
                      {show.day(d.date, { weekday: "short" })}
                    </span>
                    <span className={cn("mt-0.5 text-xl font-bold tabular-nums leading-tight", isToday ? "text-white" : "text-ink")}>{Number(d.date.slice(8))}</span>
                    {/* phones: a dot; wider screens: the word and hours */}
                    <span className={cn("mt-2 h-1.5 w-1.5 rounded-full sm:hidden", look.dot)} aria-hidden />
                    <span className={cn("mt-2 hidden w-full truncate text-xs font-medium sm:block", look.cls)}>{word}</span>
                    <span className={cn("hidden text-xs tabular-nums sm:block", isToday ? "text-white/70" : "text-muted")}>
                      {d.hours != null ? `${hhmm(d.hours)} hrs` : "\u00a0"}
                    </span>
                    <span className="sr-only">{word}</span>
                  </li>
                )
              })}
            </ol>

            <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-3 text-xs text-muted">
              <span><span className="font-semibold text-ink tabular-nums">{days}</span> {days === 1 ? "day" : "days"} worked</span>
              <span><span className="font-semibold text-ink tabular-nums">{hhmm(worked)}</span> hrs this week</span>
              {absent > 0 && <span><span className="font-semibold text-red-600 tabular-nums">{absent}</span> absent</span>}
            </p>
          </section>
        )
      })()}

      {/* Holidays: a date badge for each */}
      {space && space.holidays.length > 0 && (
        <section aria-labelledby="hol-heading" className={cn(card, "p-5")}>
          <CardHead
            icon={Palmtree}
            id="hol-heading"
            title="Upcoming holidays"
            sub={`${space.holidays.length} coming up`}
            action={<Link href={`${base}/attendance?view=calendar`} className={linkAction}>View all</Link>}
          />
          <ul className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {space.holidays.map((h) => {
              const away = todayIso ? Math.round((Date.parse(h.date) - Date.parse(todayIso)) / DAY_MS) : null
              return (
                <li key={h.id} className="flex items-center gap-3 rounded-xl bg-page p-3">
                  <span className="flex h-12 w-12 flex-shrink-0 flex-col items-center justify-center rounded-lg bg-white text-center shadow-[0_1px_2px_rgba(10,39,53,0.08)]">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-brand">{show.day(h.date, { month: "short" })}</span>
                    <span className="text-lg font-bold leading-none text-ink tabular-nums">{Number(h.date.slice(8, 10))}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-ink">{h.name}</span>
                      {h.optional && <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-muted">Optional</span>}
                    </span>
                    <span className="block text-xs text-muted">
                      {show.day(h.date, { weekday: "long" })}
                      {away != null && away >= 0 && <> · {away === 0 ? "today" : away === 1 ? "tomorrow" : `in ${away} days`}</>}
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {/* Timesheet: the days not sent, as chips */}
      {space && toSend.length > 0 && (
        <section aria-labelledby="ts-heading" className={cn(card, "p-5")}>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <CardHead icon={Timer} id="ts-heading" title="Submit your timesheet" sub={`${toSend.length} ${toSend.length === 1 ? "day" : "days"} not sent yet`} />
              <ul className="mt-3 flex flex-wrap gap-1.5 md:pl-14">
                {toSend.map((d) => (
                  <li key={d} className="rounded-full border border-brand-light/60 px-2.5 py-1 text-xs font-medium text-ink">
                    {show.day(d, { weekday: "short", day: "numeric", month: "short" })}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex items-center gap-5 md:flex-shrink-0">
              <div className="md:text-right">
                <p className="text-xs text-muted">Logged this week</p>
                <p className="text-lg font-semibold text-ink tabular-nums">{duration(space.timesheet.minutes)} hrs</p>
              </div>
              <Link href={`${base}/timesheets?day=${toSend[0]}`} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-ink">
                Open timesheet <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
        </section>
      )}

      {attention.length === 0 && (space?.courses.length ?? 0) === 0 && (
        <Activity icon={CheckCircle2} tone="bg-ink text-white">
          <p className="text-[15px] font-semibold text-ink">You&apos;re all caught up</p>
          <p className="text-sm text-muted">Approvals, courses and anything sent back to you will show here.</p>
        </Activity>
      )}

      {today && <Celebrations today={today} base={base} />}
    </div>
  )
}

/* ---------------- Profile ---------------- */

/** "1 yr 2 mos" since a date, or null before it */
function tenure(from: string): string | null {
  const start = new Date(from)
  const now = new Date()
  let months = (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth()
  if (now.getDate() < start.getDate()) months--
  if (months < 0) return null
  if (months === 0) return "new joiner"
  const y = Math.floor(months / 12)
  const m = months % 12
  return [y && `${y} yr${y > 1 ? "s" : ""}`, m && `${m} mo${m > 1 ? "s" : ""}`].filter(Boolean).join(" ")
}

type InfoRow = { icon: LucideIcon; label: string; value: string | null; href?: string }

/** A list of label / value rows with thin lines between them */
function InfoList({ rows }: { rows: InfoRow[] }) {
  return (
    <dl className="mt-3 divide-y divide-line">
      {rows.map(({ icon: Icon, label, value, href }) => (
        <div key={label} className="flex items-center gap-3 py-3">
          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden>
            <Icon className="h-4 w-4" />
          </span>
          <dt className="flex-1 text-sm text-muted">{label}</dt>
          <dd className="min-w-0 max-w-[60%] truncate text-right text-sm font-medium text-ink" title={value ?? undefined}>
            {href ? <a href={href} className="hover:text-brand hover:underline">{value}</a> : value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export async function ProfileTab({ me, shift, base }: { me: MySpace["me"]; shift: MySpace["shift"]; base: string }) {
  const show = await getDisplay()
  const since = me.joinDate ? tenure(me.joinDate) : null
  const work: InfoRow[] = [
    { icon: Network, label: "Department", value: me.department },
    { icon: MapPin, label: "Location", value: me.location },
    { icon: Building2, label: "Current work location", value: me.workLocation },
    { icon: Briefcase, label: "Work mode", value: me.workMode },
    { icon: Clock, label: "Shift", value: `${clockLabel(shift.start)} – ${clockLabel(shift.end)}` },
    {
      icon: CalendarDays,
      label: "Joined",
      value: me.joinDate ? `${show.day(me.joinDate, { day: "numeric", month: "short", year: "numeric" })}${since ? ` · ${since}` : ""}` : null,
    },
  ].filter((r) => r.value)
  const contact: InfoRow[] = [
    { icon: Mail, label: "Work email", value: me.email, href: `mailto:${me.email}` },
    { icon: Smartphone, label: "Phone", value: me.phone, href: me.phone ? `tel:${me.phone.replace(/\s+/g, "")}` : undefined },
    { icon: Globe2, label: "Personal email", value: me.personalEmail, href: me.personalEmail ? `mailto:${me.personalEmail}` : undefined },
  ].filter((r) => r.value)

  return (
    <div className="space-y-4">
      <section aria-labelledby="about-heading" className={cn(card, "p-5 motion-safe:animate-rise")}>
        <CardHead
          icon={UserRoundPen}
          id="about-heading"
          title="About me"
          sub={[me.designation, me.department].filter(Boolean).join(" · ") || undefined}
          action={
            <Link href={`${base}/me`} className={cn(linkAction, "inline-flex items-center gap-1")}>
              Full profile <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          }
        />
        <p className={cn("mt-4 whitespace-pre-line rounded-xl bg-page px-4 py-3 text-sm leading-relaxed", me.aboutMe ? "text-ink" : "text-muted")}>
          {me.aboutMe || "Nothing here yet. Add a few lines about yourself from your full profile."}
        </p>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section aria-labelledby="work-heading" className={cn(card, "p-5 motion-safe:animate-rise")} style={{ animationDelay: "80ms" }}>
          <CardHead icon={Briefcase} id="work-heading" title="Work details" />
          <InfoList rows={work} />
        </section>
        <section aria-labelledby="contact-heading" className={cn(card, "self-start p-5 motion-safe:animate-rise")} style={{ animationDelay: "160ms" }}>
          <CardHead icon={Mail} id="contact-heading" title="Contact" />
          <InfoList rows={contact} />
        </section>
      </div>
    </div>
  )
}

/* ---------------- Leave ---------------- */

/** Theme gradients for the leave rings, used in turn: navy, steel blue, deep teal, slate */
const RING_TONES: { from: string; to: string }[] = [
  { from: "#0a2735", to: "#3a5a8c" },
  { from: "#3a5a8c", to: "#9db8e0" },
  { from: "#1d4b5c", to: "#6c9bb0" },
  { from: "#334155", to: "#8a9bb4" },
]

/** A ring that shows how much of the allowance is left; it fills in when it appears */
function BalanceRing({ id, pct, tone, children }: { id: string; pct: number; tone: { from: string; to: string }; children: React.ReactNode }) {
  const grad = `ring-${id}`
  return (
    <span className="relative flex h-20 w-20 flex-shrink-0 items-center justify-center">
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
        <defs>
          <linearGradient id={grad} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={tone.from} />
            <stop offset="100%" stopColor={tone.to} />
          </linearGradient>
        </defs>
        <circle cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeWidth="3" className="text-brand-tint" />
        <circle
          cx="18"
          cy="18"
          r="15.5"
          fill="none"
          stroke={`url(#${grad})`}
          strokeWidth="3"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray="100"
          strokeDashoffset={100 - pct}
          className="motion-safe:animate-ring"
        />
      </svg>
      <span className="relative text-center leading-none">{children}</span>
    </span>
  )
}

export function LeaveTab({ balances, base }: { balances: MySpace["balances"]; base: string }) {
  const sum = (k: "available" | "booked" | "entitled") => balances.reduce((n, b) => n + b[k], 0)
  const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`
  const year = new Date().getFullYear()

  return (
    <div className="space-y-4">
      <section aria-labelledby="leave-heading" className={cn(card, "p-5 motion-safe:animate-rise")}>
        <CardHead
          icon={Palmtree}
          id="leave-heading"
          title="Leave balance"
          sub={`Year ${year}`}
          action={
            <Link href={`${base}/leave`} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white transition hover:bg-ink">
              Apply leave <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          }
        />
        {balances.length > 0 && (
          <dl className="mt-5 grid grid-cols-3 divide-x divide-line rounded-xl bg-page py-3">
            {[
              { label: "Available", value: sum("available"), cls: "text-brand" },
              { label: "Booked", value: sum("booked"), cls: "text-ink" },
              { label: "Yearly allowance", value: sum("entitled"), cls: "text-ink" },
            ].map((x) => (
              <div key={x.label} className="px-4 text-center sm:text-left">
                <dt className="text-xs text-muted">{x.label}</dt>
                <dd className={cn("text-xl font-bold tabular-nums", x.cls)}>
                  {x.value} <span className="text-xs font-medium text-muted">{x.value === 1 ? "day" : "days"}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {balances.length === 0 ? (
        <p className={cn(card, "p-6 text-center text-sm text-muted")}>No leave types are set up yet.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 3xl:grid-cols-4">
          {balances.map((b, i) => {
            const pct = b.entitled > 0 ? Math.max(0, Math.min(100, (b.available / b.entitled) * 100)) : 0
            const tone = RING_TONES[i % RING_TONES.length]
            return (
              <li key={b.id} className={cn(card, "flex items-center gap-4 p-4 motion-safe:animate-rise")} style={{ animationDelay: `${80 + i * 60}ms` }}>
                <BalanceRing id={b.id} pct={pct} tone={tone}>
                  <span className="block text-xl font-bold text-ink tabular-nums">{b.available}</span>
                  <span className="block text-[10px] font-medium uppercase tracking-wider text-muted">left</span>
                </BalanceRing>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-[15px] font-semibold text-ink">{b.name}</p>
                    <span className="rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ backgroundImage: `linear-gradient(135deg, ${tone.from}, ${tone.to})` }}>{b.code.slice(0, 3)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{b.entitled > 0 ? `${days(b.available)} of ${b.entitled} left` : days(b.available) + " left"}</p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded-full bg-page px-2 py-0.5 text-ink/70">
                      Booked <span className="font-semibold text-ink tabular-nums">{b.booked}</span>
                    </span>
                    <span className="rounded-full bg-page px-2 py-0.5 text-ink/70">
                      Allowance <span className="font-semibold text-ink tabular-nums">{b.entitled}</span>
                    </span>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/* ---------------- Attendance ---------------- */

/** Hours from a moment until now (server render of a running day) */
function hoursSince(iso: string) {
  return Math.max(0, (Date.now() - new Date(iso).getTime()) / 3_600_000)
}

/** Look of each day in the attendance list: the pill text and colours */
const ATT_PILL: Record<SpaceDay["kind"], (d: SpaceDay) => { text: string; cls: string }> = {
  worked: (d) => ({ text: d.mode === "wfh" ? "From home" : "In office", cls: "bg-brand-tint text-brand" }),
  off: (d) => ({ text: d.label ?? "Weekend", cls: "bg-page text-muted" }),
  leave: (d) => ({ text: d.label ?? "On leave", cls: "bg-amber-50 text-amber-800" }),
  missed: () => ({ text: "Absent", cls: "bg-red-50 text-red-700" }),
  today: () => ({ text: "Not checked in", cls: "bg-ink text-white" }),
  future: () => ({ text: "Upcoming", cls: "bg-white text-muted ring-1 ring-inset ring-line" }),
}

export async function AttendanceTab({ week, shift, base }: { week: SpaceDay[]; shift: MySpace["shift"]; base: string }) {
  const show = await getDisplay()
  const time = (iso: string | null) => (iso ? show.time(iso) : null)
  // The bar shows one hour either side of the shift
  const from = shift.start - 60
  const span = Math.max(60, shift.end + 60 - from)
  const at = (min: number) => `${Math.max(0, Math.min(100, ((min - from) / span) * 100))}%`

  const worked = week.reduce((n, d) => n + (d.hours ?? 0), 0)
  const present = week.filter((d) => d.kind === "worked").length
  const absent = week.filter((d) => d.kind === "missed").length
  const finished = week.filter((d) => d.hours != null).length // a running day has no total yet
  const avg = finished > 0 ? worked / finished : 0

  return (
    <section aria-labelledby="wk-heading" className={cn(card, "p-5 motion-safe:animate-rise")}>
      <CardHead
        icon={CalendarCheck}
        id="wk-heading"
        title="This week"
        sub={week.length ? `${show.day(week[0].date, { day: "numeric", month: "short" })} – ${show.day(week[week.length - 1].date, { day: "numeric", month: "short", year: "numeric" })}` : undefined}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-3 py-1.5 text-xs font-semibold text-ink">
              <Clock className="h-3.5 w-3.5 text-brand" aria-hidden /> Shift {clockLabel(shift.start)} – {clockLabel(shift.end)}
            </span>
            <Link href={`${base}/attendance`} className={cn(linkAction, "inline-flex items-center gap-1")}>
              Open attendance <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        }
      />

      <dl className="mt-5 grid grid-cols-2 gap-y-3 rounded-xl bg-page py-3 sm:grid-cols-4 sm:divide-x sm:divide-line">
        {[
          { label: "Hours worked", value: hhmm(worked), cls: "text-brand" },
          { label: "Days present", value: String(present), cls: "text-ink" },
          { label: "Absent", value: String(absent), cls: absent ? "text-red-600" : "text-ink" },
          { label: "Average a day", value: hhmm(avg), cls: "text-ink" },
        ].map((x) => (
          <div key={x.label} className="px-4">
            <dt className="text-xs text-muted">{x.label}</dt>
            <dd className={cn("text-xl font-bold tabular-nums", x.cls)}>{x.value}</dd>
          </div>
        ))}
      </dl>

      <ol className="mt-4 space-y-2">
        {week.map((d, i) => {
          const isToday = d.kind === "today" || (d.kind === "worked" && !!d.checkIn && !d.checkOut)
          const pill = isToday && d.kind === "worked" ? { text: "Working now", cls: "bg-ink text-white" } : ATT_PILL[d.kind](d)
          const workday = d.kind !== "off" && d.kind !== "leave"
          const inMin = d.checkIn ? minutesIn(d.checkIn, show.timeZone) : null
          const outMin = d.checkOut ? minutesIn(d.checkOut, show.timeZone) : null
          return (
            <li
              key={d.date}
              aria-current={isToday ? "date" : undefined}
              className={cn(
                "grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border px-3 py-2.5 motion-safe:animate-rise sm:gap-4 sm:px-4",
                isToday ? "border-brand-light bg-brand-tint/30" : d.kind === "off" ? "border-transparent bg-page/70" : "border-line"
              )}
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <span className={cn("flex h-12 w-12 flex-col items-center justify-center rounded-xl", isToday ? "bg-ink text-white" : "bg-page text-ink")}>
                <span className={cn("text-[10px] font-semibold uppercase tracking-wider", isToday ? "text-brand-light" : "text-muted")}>{show.day(d.date, { weekday: "short" })}</span>
                <span className="text-base font-bold leading-tight tabular-nums">{Number(d.date.slice(8))}</span>
              </span>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", pill.cls)}>{pill.text}</span>
                  {d.checkIn && (
                    <span className="text-sm text-ink tabular-nums" suppressHydrationWarning>
                      <span className="font-semibold">{time(d.checkIn)}</span>
                      <span className="mx-1.5 text-muted">→</span>
                      <span className="font-semibold">{time(d.checkOut) ?? "now"}</span>
                    </span>
                  )}
                </div>
                {/* Bar: the shift in light blue, the time worked filled in */}
                {workday && (
                  <div className="relative mt-2 hidden h-2 rounded-full bg-page sm:block" aria-hidden>
                    <span
                      className={cn("absolute inset-y-0 rounded-full", d.kind === "missed" ? "bg-red-100" : "bg-brand-tint")}
                      style={{ left: at(shift.start), right: `calc(100% - ${at(shift.end)})` }}
                    />
                    {inMin != null && (
                      <WorkedBar from={from} span={span} inMin={inMin} outMin={outMin} timeZone={show.timeZone} nowMin={minutesIn(new Date(), show.timeZone)} />
                    )}
                  </div>
                )}
              </div>

              <div className="text-right">
                {d.checkIn && !d.checkOut ? (
                  <>
                    <p className="text-sm font-bold text-brand tabular-nums" suppressHydrationWarning>
                      <LiveHours checkIn={d.checkIn} initial={hhmm(hoursSince(d.checkIn))} />
                    </p>
                    <p className="text-[11px] text-muted">so far</p>
                  </>
                ) : d.hours != null ? (
                  <>
                    <p className="text-sm font-bold text-ink tabular-nums">{hhmm(d.hours)}</p>
                    <p className="text-[11px] text-muted">hrs</p>
                  </>
                ) : (
                  <p className="text-sm text-ink/30">—</p>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** Birthdays, work anniversaries and new joiners as three tiles, in the Home card style. */
async function Celebrations({ today, base }: { today: HomeToday; base: string }) {
  const show = await getDisplay()
  const groups = [
    { key: "birthdays", label: "Birthdays", icon: Cake, people: today.birthdays, when: today.birthdays[0]?.on, anchor: "coming-up" },
    { key: "anniversaries", label: "Work anniversaries", icon: PartyPopper, people: today.anniversaries, when: today.anniversaries[0]?.on, anchor: "coming-up" },
    { key: "joiners", label: "New joiners", icon: UserPlus, people: today.newJoiners, when: undefined, anchor: "new-joiners" },
  ].filter((g) => g.people.length > 0)
  if (groups.length === 0) return null

  return (
    <section aria-labelledby="cel-heading" className={cn(card, "p-5")}>
      <CardHead
        icon={PartyPopper}
        id="cel-heading"
        title="Celebrations"
        sub="People to wish this week"
        action={<Link href={`${base}/celebrations`} className={linkAction}>See all</Link>}
      />
      <ul className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {groups.map(({ key, label, icon: Icon, people, when, anchor }) => (
          <li key={key}>
            <Link href={`${base}/celebrations#${anchor}`} className="group flex h-full items-center gap-3 rounded-xl bg-page p-3 transition-colors hover:bg-brand-tint">
              <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-white text-brand" aria-hidden>
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-ink group-hover:text-brand">
                  {label}
                  <span className="rounded-full bg-white px-1.5 text-[11px] font-semibold text-brand tabular-nums">{people.length}</span>
                </span>
                <span className="block truncate text-xs text-muted">
                  {people.slice(0, 2).map((p) => p.name.split(" ")[0]).join(", ")}
                  {people.length > 2 ? ` +${people.length - 2}` : ""}
                  {when ? ` · ${show.day(when, { day: "numeric", month: "short" })}` : ""}
                </span>
              </span>
              <span className="flex -space-x-2" aria-hidden>
                {people.slice(0, 3).map((p) => (
                  <Avatar key={p.id} name={p.name} image={p.image} className="h-8 w-8 text-[10px] ring-2 ring-page group-hover:ring-brand-tint" />
                ))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
