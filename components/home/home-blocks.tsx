import Link from "next/link"
import { ChevronRight, LogIn, Cake, PartyPopper, UserPlus, CheckCircle2, Home as HomeIcon, Building2, Coffee } from "lucide-react"
import type { HomeAttendance, HomeSnapshot, AttentionItem, HomeToday, HomePerson } from "@/server/home"
import { formatTime, formatDay } from "@/lib/dates"

// "2026-12-14" (a calendar day) as "14 Dec"
const day = (iso: string) => formatDay(new Date(`${iso}T00:00:00Z`))

const card = "rounded-xl border border-line bg-white"

function initialsOf(name: string) {
  return name.split(" ").filter(Boolean).map((p) => p[0]).join("").slice(0, 2).toUpperCase()
}

/* ---------------- My day: my check-in, hours, days present, leave balances ---------------- */

export function MyDay({
  attendance,
  snapshot,
  timezone,
  base,
}: {
  attendance: HomeAttendance | null
  snapshot: HomeSnapshot | null
  timezone: string
  base: string
}) {
  if (!attendance && !snapshot) return null

  let status: { dot: string; title: string; sub?: string; action?: boolean } | null = null
  if (attendance) {
    if (attendance.dayOff) {
      status = { dot: "bg-gray-300", title: attendance.dayOff, sub: "No check-in needed today" }
    } else if (!attendance.checkIn) {
      status = { dot: "bg-green-700", title: "Not checked in yet", action: true }
    } else if (attendance.checkOut) {
      status = {
        dot: "bg-gray-400",
        title: `Checked out at ${formatTime(new Date(attendance.checkOut), timezone)}`,
        sub: `In at ${formatTime(new Date(attendance.checkIn), timezone)}`,
      }
    } else {
      status = {
        dot: "bg-emerald-500",
        title: `Checked in at ${formatTime(new Date(attendance.checkIn), timezone)}`,
        sub: attendance.workMode === "wfh" ? "Working from home" : attendance.workMode === "office" ? "In the office" : undefined,
      }
    }
  }
  const ModeIcon = attendance?.dayOff ? Coffee : attendance?.workMode === "wfh" ? HomeIcon : Building2

  return (
    <section aria-labelledby="myday-heading" className={`${card} flex flex-col`}>
      <h2 id="myday-heading" className="px-5 pt-4 text-[15px] font-semibold text-ink">My day</h2>

      {status && (
        <div className="flex items-center gap-3 px-5 pt-3">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand">
            <ModeIcon className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink">
              <span className={`h-2 w-2 rounded-full ${status.dot}`} aria-hidden />
              <span className="truncate">{status.title}</span>
            </p>
            {status.sub && <p className="text-xs text-muted truncate">{status.sub}</p>}
          </div>
          {status.action && (
            <Link
              href={`${base}/attendance`}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-brand text-[13px] font-semibold text-white hover:bg-brand-dark flex-shrink-0"
            >
              <LogIn className="h-4 w-4" aria-hidden /> Check in
            </Link>
          )}
        </div>
      )}

      {snapshot && (
        <div className="mt-4 grid grid-cols-2 border-t border-line">
          <Link href={`${base}/timesheets`} className="px-5 py-3 hover:bg-page border-r border-line">
            <span className="block text-xl font-semibold text-ink tabular-nums">{snapshot.hoursThisWeek}</span>
            <span className="text-xs text-muted">Hours this week</span>
          </Link>
          <Link href={`${base}/attendance`} className="px-5 py-3 hover:bg-page">
            <span className="block text-xl font-semibold text-ink tabular-nums">{snapshot.daysPresentThisMonth}</span>
            <span className="text-xs text-muted">Days present this month</span>
          </Link>
        </div>
      )}

      {snapshot && snapshot.balances.length > 0 && (
        <div className="mt-auto border-t border-line px-5 py-3">
          <p className="mb-2 text-xs text-muted">Leave available</p>
          <ul className="flex flex-wrap gap-1.5">
            {snapshot.balances.slice(0, 4).map((b) => (
              <li key={b.leaveTypeId}>
                <Link
                  href={`${base}/leave`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-page px-2.5 py-1 text-[13px] text-ink hover:bg-brand-tint"
                >
                  {b.name}
                  <span className="font-semibold tabular-nums">{b.available}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/* ---------------- Needs your attention: counts with links ---------------- */

export function Attention({ items }: { items: AttentionItem[] }) {
  return (
    <section aria-labelledby="attention-heading" className={`${card} flex flex-col`}>
      <h2 id="attention-heading" className="flex items-center gap-2 px-5 pt-4 pb-2 text-[15px] font-semibold text-ink">
        Needs your attention
        {items.length > 0 && (
          <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-white tabular-nums">
            {items.reduce((n, i) => n + i.count, 0)}
          </span>
        )}
      </h2>
      {items.length === 0 ? (
        <div className="flex flex-1 items-center gap-3 px-5 pb-5 pt-2">
          <CheckCircle2 className="h-8 w-8 text-emerald-500 flex-shrink-0" aria-hidden />
          <div>
            <p className="text-sm font-semibold text-ink">You&apos;re all caught up</p>
            <p className="text-xs text-muted">Approvals, timesheets and tickets that need you will show here.</p>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-line pb-1">
          {items.map((i) => (
            <li key={i.kind}>
              <Link href={i.href} className="group flex items-center gap-3 px-5 py-2.5 hover:bg-page">
                <span className="flex-1 min-w-0 truncate text-sm text-ink">{i.label}</span>
                <span className="rounded-md bg-brand-tint px-2 py-0.5 text-xs font-semibold text-brand tabular-nums">{i.count}</span>
                <ChevronRight className="h-4 w-4 text-gray-400 group-hover:text-brand" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* ---------------- Today: celebrations and new joiners, one compact block ---------------- */

function CelebrationLine({
  icon: Icon,
  label,
  people,
  base,
  next,
  anchor,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  people: HomePerson[]
  base: string
  next?: string
  anchor: string
}) {
  if (people.length === 0) return null
  const first = people.slice(0, 2).map((p) => p.name.split(" ")[0]).join(", ")
  const more = people.length - 2
  return (
    <li>
      <Link href={`${base}/celebrations#${anchor === "new-joiners" ? "new-joiners" : "coming-up"}`} className="group -mx-2 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-page">
      <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink group-hover:text-brand">
          {label} <span className="font-normal text-muted tabular-nums">{people.length}</span>
        </p>
        <p className="truncate text-xs text-muted">
          {first}
          {more > 0 ? ` +${more}` : ""}
          {next ? `, next ${next}` : ""}
        </p>
      </div>
      <span className="flex -space-x-1.5" aria-hidden>
        {people.slice(0, 3).map((p) => (
          <span
            key={p.id}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-tint text-[10px] font-semibold text-brand ring-2 ring-white"
          >
            {initialsOf(p.name)}
          </span>
        ))}
      </span>
      <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-400 group-hover:text-brand" aria-hidden />
      </Link>
    </li>
  )
}

export function TodayCelebrations({ today, base }: { today: HomeToday | null; base: string }) {
  if (!today) return null
  const total = today.birthdays.length + today.anniversaries.length + today.newJoiners.length
  if (total === 0) return null
  return (
    <div className="border-t border-line px-5 py-3">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-ink">Celebrations</h3>
        <Link href={`${base}/celebrations`} className="text-sm font-semibold text-brand hover:text-brand-dark">See all</Link>
      </div>
      <ul className="mt-1 divide-y divide-line">
        <CelebrationLine icon={Cake} label="Birthdays" anchor="birthdays" people={today.birthdays} base={base} next={today.birthdays[0] ? day(today.birthdays[0].on) : undefined} />
        <CelebrationLine icon={PartyPopper} label="Anniversaries" anchor="anniversaries" people={today.anniversaries} base={base} next={today.anniversaries[0] ? day(today.anniversaries[0].on) : undefined} />
        <CelebrationLine icon={UserPlus} label="New joiners" anchor="new-joiners" people={today.newJoiners} base={base} />
      </ul>
    </div>
  )
}
