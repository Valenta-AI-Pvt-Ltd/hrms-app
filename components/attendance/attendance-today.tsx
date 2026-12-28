"use client"

import { useState } from "react"
import { Building2, CalendarOff, Clock3, Home, LogIn, LogOut, MapPin, PartyPopper, Sofa, StickyNote, Timer } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import type { AttendanceRow } from "@/lib/attendance"
import { MAX_REASON, type GeofenceMode } from "@/lib/geofence"
import { clockLabel, type Shift } from "@/lib/shift"
import { cn } from "@/lib/utils"
import { hhmm, LiveTimer, minutesOf, useNow, workedMinutes } from "./attendance-time"
import { SpotLabel } from "./spot"
import { useCheckIn } from "./use-check-in"

const button = "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition disabled:opacity-60"

/** Today: checked in or not, the time so far, and the button for what comes next. */
export function AttendanceToday({ orgSlug, today: d, shift, geofence }: { orgSlug: string; today: AttendanceRow; shift: Shift; geofence: GeofenceMode }) {
  const show = useDisplay()
  const now = useNow(30000)
  const [note, setNote] = useState("")
  const [reason, setReason] = useState("")
  const att = useCheckIn(orgSlug, geofence, () => { setNote(""); setReason("") })
  const pending = att.pending
  const busy = att.step === "locating" ? "Getting your location…" : null
  const clock = (moment: string | null) => (moment ? show.time(moment) : "—")
  const live = !!d.checkIn && !d.checkOut
  const place = d.home ? "Working from home" : d.where.in?.inside === false ? "Away from the office" : "In the office"
  const status = live ? `Checked in · ${place}` : d.checkOut ? "Checked out" : d.state === "leave" ? `On leave · ${d.detail}` : d.state === "holiday" ? `Holiday · ${d.detail}` : d.state === "weekend" ? "Weekend" : "Not checked in yet"
  const StatusIcon = live ? (d.home ? Home : Building2) : d.checkOut ? LogOut : d.state === "leave" ? CalendarOff : d.state === "holiday" ? PartyPopper : d.state === "weekend" ? Sofa : Clock3

  // How much of the shift is done, for the ring and the bar
  const shiftMin = Math.max(1, shift.end - shift.start)
  const worked = workedMinutes(d, live ? now : null) ?? 0
  const part = Math.min(1, worked / shiftMin)
  const zone = show.companyTimeZone
  const at = (m: number) => `${Math.min(100, Math.max(0, ((m - shift.start) / shiftMin) * 100))}%`
  const inAt = d.checkIn ? minutesOf(d.checkIn, zone) : null
  const nowAt = now ? minutesOf(now, zone) : null
  const outAt = d.checkOut ? minutesOf(d.checkOut, zone) : live ? nowAt : null
  const left = Math.max(0, shiftMin - worked)

  return (
    <section aria-label="Today" className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand px-5 py-5 text-white shadow-lg shadow-ink/10 sm:px-6 sm:py-6">
      <span className="pointer-events-none absolute -right-16 -top-20 h-60 w-60 rounded-full bg-white/5" aria-hidden />
      <span className="pointer-events-none absolute -bottom-24 left-1/3 h-48 w-48 rounded-full bg-brand-light/10" aria-hidden />

      <div className="relative flex flex-wrap items-center gap-x-4 gap-y-5 sm:gap-x-8">
        {/* Ring: share of the shift worked */}
        <div className="relative h-20 w-20 flex-shrink-0 sm:h-28 sm:w-28" aria-hidden>
          <svg viewBox="0 0 100 100" className="h-20 w-20 -rotate-90 sm:h-28 sm:w-28">
            <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="9" />
            <circle cx="50" cy="50" r="42" fill="none" stroke={live ? "#6ee7b7" : "#9db8e0"} strokeWidth="9" strokeLinecap="round" pathLength={100} strokeDasharray="100" strokeDashoffset={100 - part * 100} className="transition-[stroke-dashoffset] duration-700" />
          </svg>
          <span className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-base font-semibold leading-none tabular-nums sm:text-xl">{Math.round(part * 100)}%</span>
            <span className="mt-1 text-[10px] text-white/70">of shift</span>
          </span>
        </div>

        <div className="min-w-0 flex-1 basis-[12rem] sm:basis-64">
          <p className="text-sm text-brand-light">Today · {show.day(d.date, { weekday: "long", day: "numeric", month: "short" })}</p>
          <p className="mt-1.5 inline-flex max-w-full items-center gap-2 rounded-full bg-white/10 py-1 pl-2 pr-3 text-sm font-semibold ring-1 ring-inset ring-white/15 sm:text-lg">
            <span className="relative flex h-2.5 w-2.5" aria-hidden>
              {live && <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping" />}
              <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", live ? "bg-emerald-400" : d.checkOut ? "bg-brand-light" : "bg-white/40")} />
            </span>
            <StatusIcon className="h-4 w-4" aria-hidden /> {status}
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-white/70">
            <Clock3 className="h-4 w-4" aria-hidden /> Shift {clockLabel(shift.start)} – {clockLabel(shift.end)}{show.timeZone !== show.companyTimeZone && " (company time)"}
          </p>
        </div>

        <dl className="grid w-full grid-cols-3 gap-2 sm:w-auto sm:gap-3">
          <Figure icon={LogIn} label="Checked in">{clock(d.checkIn)}</Figure>
          <Figure icon={Timer} label={live ? "Worked so far" : "Worked"} strong={live}>{live ? <LiveTimer since={d.checkIn!} /> : d.hours !== null ? hhmm(d.hours * 60) : "—"}</Figure>
          <Figure icon={LogOut} label="Checked out">{clock(d.checkOut)}</Figure>
        </dl>
      </div>

      {/* The shift as a bar: where you checked in, and now */}
      {d.checkIn && (
        <div className="relative mt-6">
          <div className="relative h-2.5 rounded-full bg-white/10">
            {inAt !== null && outAt !== null && (
              <span
                className={cn("absolute inset-y-0 rounded-full", live ? "bg-[repeating-linear-gradient(90deg,#6ee7b7_0_8px,#34d399_8px_14px)]" : "bg-brand-light")}
                style={{ left: at(inAt), width: `calc(${at(outAt)} - ${at(inAt)})` }}
              />
            )}
            {live && nowAt !== null && (
              <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-emerald-400 shadow" style={{ left: at(nowAt) }} aria-hidden />
            )}
          </div>
          <div className="mt-2 flex justify-between text-[11px] tabular-nums text-white/60">
            <span>{clockLabel(shift.start)}</span>
            <span className="text-white/80" suppressHydrationWarning>{live ? (left > 0 ? `${hhmm(left)} left in your shift` : "Shift time done") : `${hhmm(worked)} worked`}</span>
            <span>{clockLabel(shift.end)}</span>
          </div>
        </div>
      )}

      {live && (
        <form onSubmit={(e) => { e.preventDefault(); att.checkOut(note, d.home) }} className="relative mt-5 flex flex-col gap-2.5 rounded-2xl bg-white/5 p-2.5 ring-1 ring-inset ring-white/10 sm:flex-row">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Note for check-out</span>
            <StickyNote className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" aria-hidden />
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Add a note for check-out (optional)" className="h-11 w-full rounded-xl border border-white/15 bg-white/10 pl-9 pr-3 text-sm text-white placeholder:text-white/50 focus:border-white/60 focus:outline-none" />
          </label>
          <button type="submit" disabled={pending} className={cn(button, "bg-orange-500 text-white shadow-lg shadow-orange-900/20 hover:bg-orange-600")}>
            <LogOut className="h-4 w-4" aria-hidden /> {busy ?? (pending ? "Checking out…" : "Check out")}
          </button>
        </form>
      )}
      {!d.checkIn && !att.askReason && (
        // One button, as on Home: office or home comes from approved work-from-home requests and the work mode
        <div className="relative mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <button type="button" disabled={pending} onClick={() => att.checkIn("auto")} className={cn(button, "min-w-44 bg-white text-ink shadow-lg shadow-black/10 hover:bg-brand-tint")}><LogIn className="h-4 w-4" aria-hidden /> {busy ?? (pending ? "Checking in…" : "Check in")}</button>
          <p className="text-xs text-white/60">Office or work from home is set for you from approved requests</p>
        </div>
      )}
      {!d.checkIn && att.askReason && (
        <form onSubmit={(e) => { e.preventDefault(); att.sendReason(reason) }} className="relative mt-5 rounded-2xl bg-white/5 p-4 ring-1 ring-inset ring-white/10">
          <p role="alert" className="text-sm text-amber-200">{att.message}</p>
          <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
            <input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={MAX_REASON} autoFocus aria-label="Reason for checking in away from the office" placeholder="For example: client visit" className="h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/10 px-3 text-sm text-white placeholder:text-white/50 focus:border-white/60 focus:outline-none" />
            <button type="submit" disabled={pending || !reason.trim()} className={cn(button, "bg-white text-ink hover:bg-brand-tint")}>{pending ? "Checking in…" : "Check in"}</button>
            <button type="button" disabled={pending} onClick={() => att.checkIn("wfh")} className={cn(button, "border border-white/30 hover:bg-white/10")}><Home className="h-4 w-4" aria-hidden /> Work from home</button>
            <button type="button" disabled={pending} onClick={() => { att.cancelReason(); setReason("") }} className="px-2 text-sm text-white/70 hover:text-white">Cancel</button>
          </div>
        </form>
      )}
      {(d.where.in || d.where.out) && (
        <div className="relative mt-4 flex flex-wrap gap-x-5 gap-y-1">
          {d.where.in && <SpotLabel spot={d.where.in} label="Check-in" dark />}
          {d.where.out && <SpotLabel spot={d.where.out} label="Check-out" dark />}
          {d.where.in?.reason && <span className="text-xs text-white/70">Reason: {d.where.in.reason}</span>}
        </div>
      )}
      {!d.checkIn && geofence !== "off" && !att.askReason && (
        <p className="relative mt-3 flex items-center gap-1.5 text-xs text-white/60"><MapPin className="h-3.5 w-3.5" aria-hidden /> Your location is checked against your office when you check in.</p>
      )}
      {d.checkOut && d.note && <p className="relative mt-4 flex items-start gap-2 break-words rounded-xl bg-white/10 px-3 py-2 text-sm text-white/85"><StickyNote className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden /> {d.note}</p>}
      {att.message && !att.askReason && <p role="alert" className="relative mt-3 rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-100">{att.message}</p>}
    </section>
  )
}

function Figure({ icon: Icon, label, strong, children }: { icon: typeof Clock3; label: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0 rounded-xl px-3 py-2.5 ring-1 ring-inset sm:min-w-[7.5rem]", strong ? "bg-emerald-400/15 ring-emerald-300/30" : "bg-white/10 ring-white/10")}>
      <dt className="flex items-center gap-1 whitespace-nowrap text-[11px] text-white/70"><Icon className="h-3.5 w-3.5" aria-hidden /> {label}</dt>
      <dd className={cn("mt-0.5 truncate text-base font-semibold tabular-nums sm:text-lg", strong && "text-emerald-200")} suppressHydrationWarning>{children}</dd>
    </div>
  )
}
