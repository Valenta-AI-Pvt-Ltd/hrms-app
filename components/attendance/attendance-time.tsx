"use client"

import { useEffect, useState } from "react"
import { zonedParts } from "@/lib/dates"

/** The current time, refreshed every `ms` (null until the page has loaded in the browser). */
export function useNow(ms: number) {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    const tick = () => setNow(new Date())
    tick()
    const id = setInterval(tick, ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

/** 3725000 ms → "01:02:05" */
export const hms = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const sec = t % 60
  return [h, m, sec].map((n) => String(n).padStart(2, "0")).join(":")
}

/** 562 minutes → "09:22" */
export const hhmm = (min: number) => {
  const m = Math.max(0, Math.round(Math.abs(min)))
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
}

/** Time worked since check-in, ticking every second. */
export function LiveTimer({ since }: { since: string }) {
  const now = useNow(1000)
  if (!now) return <span>--:--:--</span>
  return <span suppressHydrationWarning>{hms(now.getTime() - new Date(since).getTime())}</span>
}

/** Minutes after midnight on the company's clock, because shifts are written in it. */
export const minutesOf = (moment: string | Date, companyTimeZone: string) => {
  const { hour, minute } = zonedParts(companyTimeZone, new Date(moment))
  return hour * 60 + minute
}

/** Minutes worked on a day; while still checked in, counted up to `now`. */
export function workedMinutes(d: { checkIn: string | null; checkOut: string | null; hours: number | null }, now: Date | null): number | null {
  if (d.hours !== null) return Math.round(d.hours * 60)
  if (d.checkIn && d.checkOut) return Math.round((new Date(d.checkOut).getTime() - new Date(d.checkIn).getTime()) / 60000)
  if (d.checkIn && now) return Math.round((now.getTime() - new Date(d.checkIn).getTime()) / 60000)
  return null
}
