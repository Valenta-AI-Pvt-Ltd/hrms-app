"use client"

import { useState } from "react"
import { Building2, Home, LogOut, MapPin } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import type { AttendanceRow } from "@/lib/attendance"
import { MAX_REASON, type GeofenceMode } from "@/lib/geofence"
import { clockLabel, type Shift } from "@/lib/shift"
import { cn } from "@/lib/utils"
import { hhmm, LiveTimer } from "./attendance-time"
import { SpotLabel } from "./spot"
import { useCheckIn } from "./use-check-in"

const button = "inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60"

/** Today: checked in or not, the time so far, and the button for what comes next. */
export function AttendanceToday({ orgSlug, today: d, shift, geofence }: { orgSlug: string; today: AttendanceRow; shift: Shift; geofence: GeofenceMode }) {
  const show = useDisplay()
  const [note, setNote] = useState("")
  const [reason, setReason] = useState("")
  const att = useCheckIn(orgSlug, geofence, () => { setNote(""); setReason("") })
  const pending = att.pending
  const busy = att.step === "locating" ? "Getting your location…" : null
  const clock = (moment: string | null) => (moment ? show.time(moment) : "—")
  const live = !!d.checkIn && !d.checkOut
  const place = d.home ? "Working from home" : d.where.in?.inside === false ? "Away from the office" : "In the office"
  const status = live ? `Checked in · ${place}` : d.checkOut ? "Checked out" : d.state === "leave" ? `On leave · ${d.detail}` : d.state === "holiday" ? `Holiday · ${d.detail}` : d.state === "weekend" ? "Weekend" : "Not checked in yet"

  return (
    <section aria-label="Today" className="rounded-2xl bg-ink px-5 py-5 text-white sm:px-6">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-sm text-white/70">Today · {show.day(d.date, { weekday: "long", day: "numeric", month: "short" })}</p>
          <p className="mt-1 flex items-center gap-2.5 text-lg font-semibold">
            <span className={cn("h-2.5 w-2.5 flex-shrink-0 rounded-full", live ? "bg-emerald-400" : "bg-white/40")} aria-hidden /> {status}
          </p>
          <p className="mt-1 text-sm text-white/70">Shift {clockLabel(shift.start)} – {clockLabel(shift.end)}{show.timeZone !== show.companyTimeZone && " (company time)"}</p>
        </div>
        <dl className="flex gap-6 sm:gap-8">
          <Figure label="Checked in">{clock(d.checkIn)}</Figure>
          <Figure label={live ? "Worked so far" : "Worked"}>{live ? <LiveTimer since={d.checkIn!} /> : d.hours !== null ? hhmm(d.hours * 60) : "—"}</Figure>
          <Figure label="Checked out">{clock(d.checkOut)}</Figure>
        </dl>
        {live && (
          <form onSubmit={(e) => { e.preventDefault(); att.checkOut(note, d.home) }} className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto lg:min-w-[22rem]">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} aria-label="Note for check-out" placeholder="Add a note for check-out" className="h-11 min-w-0 flex-1 rounded-lg border border-white/25 bg-white/10 px-3 text-sm text-white placeholder:text-white/60 focus:border-white focus:outline-none" />
            <button type="submit" disabled={pending} className={cn(button, "bg-orange-600 text-white hover:bg-orange-700")}><LogOut className="h-4 w-4" aria-hidden /> {busy ?? (pending ? "Checking out…" : "Check out")}</button>
          </form>
        )}
        {!d.checkIn && !att.askReason && (
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={pending} onClick={() => att.checkIn("office")} className={cn(button, "bg-white text-ink hover:bg-page")}><Building2 className="h-4 w-4" aria-hidden /> {busy ?? "Check in at office"}</button>
            <button type="button" disabled={pending} onClick={() => att.checkIn("wfh")} className={cn(button, "border border-white/40 hover:bg-white/10")}><Home className="h-4 w-4" aria-hidden /> Work from home</button>
          </div>
        )}
      </div>
      {!d.checkIn && att.askReason && (
        <form onSubmit={(e) => { e.preventDefault(); att.sendReason(reason) }} className="mt-4 rounded-xl bg-white/10 p-4">
          <p role="alert" className="text-sm text-amber-200">{att.message}</p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={MAX_REASON} autoFocus aria-label="Reason for checking in away from the office" placeholder="For example: client visit" className="h-11 min-w-0 flex-1 rounded-lg border border-white/25 bg-white/10 px-3 text-sm text-white placeholder:text-white/60 focus:border-white focus:outline-none" />
            <button type="submit" disabled={pending || !reason.trim()} className={cn(button, "bg-white text-ink hover:bg-page")}>{pending ? "Checking in…" : "Check in"}</button>
            <button type="button" disabled={pending} onClick={() => att.checkIn("wfh")} className={cn(button, "border border-white/40 hover:bg-white/10")}><Home className="h-4 w-4" aria-hidden /> Work from home</button>
            <button type="button" disabled={pending} onClick={() => { att.cancelReason(); setReason("") }} className="px-2 text-sm text-white/70 hover:text-white">Cancel</button>
          </div>
        </form>
      )}
      {(d.where.in || d.where.out) && (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
          {d.where.in && <SpotLabel spot={d.where.in} label="Check-in" dark />}
          {d.where.out && <SpotLabel spot={d.where.out} label="Check-out" dark />}
          {d.where.in?.reason && <span className="text-xs text-white/70">Reason: {d.where.in.reason}</span>}
        </div>
      )}
      {!d.checkIn && geofence !== "off" && !att.askReason && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-white/60"><MapPin className="h-3.5 w-3.5" aria-hidden /> Your location is checked against your office when you check in.</p>
      )}
      {d.checkOut && d.note && <p className="mt-3 break-words text-sm text-white/80">Note: {d.note}</p>}
      {att.message && !att.askReason && <p role="alert" className="mt-3 text-sm text-red-300">{att.message}</p>}
    </section>
  )
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="whitespace-nowrap text-xs text-white/70">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums" suppressHydrationWarning>{children}</dd>
    </div>
  )
}
