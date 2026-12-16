"use client"

import { useDisplay } from "@/components/display-provider"
import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Building2, Home, LogOut, CheckCircle2, CalendarOff, XCircle } from "lucide-react"
import { checkIn, checkOut } from "@/server/actions/attendance"
import { cn } from "@/lib/utils"
import { type AttendanceDay, type Shift, LiveTimer } from "./attendance-time"
import { AttendanceViews, type AttendanceView } from "./attendance-views"

export type { AttendanceView }

type Props = {
  orgSlug: string
  todayLabel: string
  todayIso: string
  checkInAt: string | null
  checkOutAt: string | null
  mode: string | null
  hours: number | null
  days: AttendanceDay[] // last 4 weeks, for the figures
  present: number
  wfh: number
  missed: number
  shift: Shift
  view: AttendanceView
  at: string
  period: AttendanceDay[] // the week or month being viewed
}

/** A clock that ticks every 30 seconds (shown after the page loads, so server and browser agree). */
function LiveClock() {
  const show = useDisplay()
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    const tick = () => setNow(new Date())
    tick()
    const id = setInterval(tick, 30000)
    return () => clearInterval(id)
  }, [])
  if (!now) return <span className="inline-block h-10 w-36" aria-hidden />
  return (
    <span className="text-4xl font-semibold tracking-tight text-ink tabular-nums" suppressHydrationWarning>
      {show.time(now)}
    </span>
  )
}

export function AttendancePanel(p: Props) {
  const show = useDisplay()
  const router = useRouter()
  const [pending, start] = useTransition()
  const [message, setMessage] = useState("")

  function run(fn: () => Promise<{ ok: boolean; message?: string }>) {
    setMessage("")
    start(async () => {
      const res = await fn()
      if (!res.ok) setMessage(res.message ?? "Something went wrong")
      router.refresh()
    })
  }

  const leave = p.days.filter((d) => d.kind === "leave").length
  const worked = p.present + p.wfh
  const workingDays = worked + p.missed
  const rate = workingDays > 0 ? Math.round((worked / workingDays) * 100) : 0

  const state = !p.checkInAt ? "out" : !p.checkOutAt ? "in" : "done"
  const R = 46
  const C = 2 * Math.PI * R

  const figures = [
    { label: "Present", value: p.present, icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600" },
    { label: "Work from home", value: p.wfh, icon: Home, tone: "bg-teal-50 text-teal-600" },
    { label: "On leave", value: leave, icon: CalendarOff, tone: "bg-amber-50 text-amber-600" },
    { label: "Missed days", value: p.missed, icon: XCircle, tone: "bg-red-50 text-red-600" },
  ]

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold text-ink leading-tight">Attendance</h1>
        <p className="text-sm text-muted mt-1">Check in each working day and see your time week by week.</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 xl:items-stretch">
        {/* Today */}
        <section aria-labelledby="today-heading" className="xl:col-span-2 flex flex-col rounded-xl border border-line bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 id="today-heading" className="text-sm font-medium text-muted">{p.todayLabel}</h2>
              <div className="mt-1"><LiveClock /></div>
            </div>
            <span
              className={cn(
                "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold",
                state === "out" && "bg-green-50 text-green-800",
                state === "in" && "bg-emerald-50 text-emerald-700",
                state === "done" && "bg-page text-ink"
              )}
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  state === "out" && "bg-green-700",
                  state === "in" && "bg-emerald-500 animate-pulse",
                  state === "done" && "bg-gray-400"
                )}
                aria-hidden
              />
              {state === "out" && "Yet to check in"}
              {state === "in" && (p.mode === "wfh" ? "Working from home" : "In the office")}
              {state === "done" && "Checked out"}
            </span>
          </div>

          {/* Times */}
          <dl className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line text-center">
            <div className="bg-white px-3 py-3">
              <dt className="text-xs text-muted">Check in</dt>
              <dd className="mt-0.5 text-[15px] font-semibold text-ink tabular-nums" suppressHydrationWarning>{p.checkInAt ? show.time(p.checkInAt) : "—"}</dd>
            </div>
            <div className="bg-white px-3 py-3">
              <dt className="text-xs text-muted">Check out</dt>
              <dd className="mt-0.5 text-[15px] font-semibold text-ink tabular-nums" suppressHydrationWarning>{p.checkOutAt ? show.time(p.checkOutAt) : "—"}</dd>
            </div>
            <div className="bg-white px-3 py-3">
              <dt className="text-xs text-muted">{p.checkInAt && !p.checkOutAt ? "Working for" : "Hours today"}</dt>
              <dd className="mt-0.5 text-[15px] font-semibold text-ink tabular-nums">
                {p.checkInAt && !p.checkOutAt ? <LiveTimer since={p.checkInAt} /> : p.hours != null ? `${p.hours} h` : "—"}
              </dd>
            </div>
          </dl>

          {/* Actions */}
          <div className="mt-auto pt-5 flex flex-col sm:flex-row sm:items-center gap-3">
            {state === "out" && (
              <>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => checkIn(p.orgSlug, "office"))}
                  className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
                >
                  <Building2 className="h-4 w-4" aria-hidden /> {pending ? "Checking in…" : "Check in at office"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => checkIn(p.orgSlug, "wfh"))}
                  className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"
                >
                  <Home className="h-4 w-4" aria-hidden /> Work from home
                </button>
              </>
            )}
            {state === "in" && (
              <>
                <p className="flex-1 text-sm text-muted" suppressHydrationWarning>
                  Working since <span className="font-semibold text-ink">{show.time(p.checkInAt!)}</span>. Check out when you finish for the day.
                </p>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => checkOut(p.orgSlug))}
                  className="h-10 px-4 inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-60 self-start sm:self-auto"
                >
                  <LogOut className="h-4 w-4" aria-hidden /> {pending ? "Checking out…" : "Check out"}
                </button>
              </>
            )}
            {state === "done" && (
              <p className="flex items-center gap-2 text-sm text-muted">
                <CheckCircle2 className="h-5 w-5 text-emerald-500" aria-hidden /> You&apos;re done for today. See you tomorrow.
              </p>
            )}
          </div>
          {message && <p role="alert" className="mt-3 text-sm text-red-600">{message}</p>}
        </section>

        {/* Attendance rate */}
        <section aria-labelledby="rate-heading" className="flex flex-col items-center justify-center rounded-xl border border-line bg-white p-5 sm:p-6 text-center">
          <h2 id="rate-heading" className="text-[15px] font-semibold text-ink">Attendance rate</h2>
          <p className="text-xs text-muted">Last 4 weeks</p>
          <div className="relative mt-4 h-32 w-32">
            <svg viewBox="0 0 112 112" className="h-32 w-32 -rotate-90" aria-hidden>
              <circle cx="56" cy="56" r={R} fill="none" stroke="currentColor" strokeWidth="10" className="text-page" />
              <circle
                cx="56" cy="56" r={R} fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round"
                className={rate >= 90 ? "text-emerald-500" : rate >= 70 ? "text-brand" : "text-amber-500"}
                strokeDasharray={C}
                strokeDashoffset={C * (1 - rate / 100)}
              />
            </svg>
            <span className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-semibold text-ink tabular-nums">{rate}%</span>
            </span>
          </div>
          <p className="mt-3 text-sm text-muted">
            <span className="font-semibold text-ink tabular-nums">{worked}</span> of <span className="tabular-nums">{workingDays}</span> working days
          </p>
        </section>
      </div>

      {/* Figure strip */}
      <section aria-label="Last 4 weeks" className="grid grid-cols-2 xl:grid-cols-4 gap-px overflow-hidden rounded-xl border border-line bg-line">
        {figures.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="relative bg-white px-5 py-4">
            <span className={cn("absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg", tone)} aria-hidden>
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="block text-[28px] font-semibold leading-none text-ink tabular-nums">{value}</span>
            <span className="mt-2 block text-sm text-muted">{label}</span>
            <span className="block text-xs text-muted">Last 4 weeks</span>
          </div>
        ))}
      </section>

      <AttendanceViews view={p.view} at={p.at} period={p.period} shift={p.shift} todayIso={p.todayIso} />
    </div>
  )
}
