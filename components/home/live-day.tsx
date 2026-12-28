"use client"

import { useNow } from "@/components/attendance/attendance-time"
import { minutesIn } from "@/lib/day-minutes"

type Bar = { from: number; span: number; inMin: number; outMin: number | null; timeZone: string; nowMin: number }

const pos = (min: number, from: number, span: number) => Math.max(0, Math.min(100, ((min - from) / span) * 100))

/** The worked part of a day's bar. While the day is still running it grows with the clock. */
export function WorkedBar({ from, span, inMin, outMin, timeZone, nowMin }: Bar) {
  const now = useNow(30_000)
  const end = outMin ?? (now ? minutesIn(now, timeZone) : nowMin)
  const left = pos(inMin, from, span)
  // at least a sliver, so a fresh check-in is visible
  const right = Math.max(pos(end, from, span), Math.min(100, left + 1.5))
  return (
    <span
      className="absolute inset-y-0 origin-left rounded-full bg-gradient-to-r from-ink to-brand transition-[right] duration-700 motion-safe:animate-grow-x"
      style={{ left: `${left}%`, right: `${100 - right}%` }}
    >
      {outMin == null && <span className="absolute -right-1 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-white bg-brand shadow motion-safe:animate-pulse" />}
    </span>
  )
}

/** Hours worked so far today, as 00:00, ticking. */
export function LiveHours({ checkIn, initial }: { checkIn: string; initial: string }) {
  const now = useNow(30_000)
  if (!now) return <>{initial}</>
  const min = Math.max(0, Math.floor((now.getTime() - new Date(checkIn).getTime()) / 60_000))
  return <>{`${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`}</>
}
