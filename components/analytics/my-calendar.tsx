"use client"

import { useState } from "react"
import { cn } from "@/lib/utils"

export type CalDay = { date: string; label: string; look: Look | null; text: string }
export type Look = "office" | "home" | "leave" | "absent" | "open" | "holiday" | "off" | "today"

/** The colours of a day. The same as the legend under the calendar. */
export const LOOKS: Record<Look, { name: string; cls: string; dot: string }> = {
  office: { name: "Office", cls: "bg-[#3a6fb5] text-white", dot: "bg-[#3a6fb5]" },
  home: { name: "Home", cls: "bg-[#b9cbe6] text-ink", dot: "bg-[#b9cbe6]" },
  leave: { name: "Leave", cls: "bg-[#0f9f8f] text-white", dot: "bg-[#0f9f8f]" },
  absent: { name: "Absent", cls: "bg-[#e0527a] text-white", dot: "bg-[#e0527a]" },
  open: { name: "No check-out", cls: "bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-300", dot: "bg-amber-200" },
  holiday: { name: "Holiday", cls: "bg-[#f1f3f5] text-ink", dot: "bg-[#f1f3f5] ring-1 ring-line" },
  off: { name: "Day off", cls: "bg-[#f1f3f5] text-muted", dot: "bg-[#f1f3f5] ring-1 ring-line" },
  today: { name: "Today", cls: "border border-dashed border-[#9aa6b2] bg-white text-ink", dot: "border border-dashed border-[#9aa6b2] bg-white" },
}

/** A month of my days. Choosing a day says what happened on it. */
export function MyCalendar({ days, start }: { days: CalDay[]; start: string | null }) {
  const [picked, setPicked] = useState(start ?? days.at(-1)?.date ?? "")
  const day = days.find((d) => d.date === picked)
  const lead = days.length ? (new Date(`${days[0].date}T00:00:00Z`).getUTCDay() + 6) % 7 : 0
  const shown = (Object.keys(LOOKS) as Look[]).filter((k) => k !== "today" && days.some((d) => d.look === k))
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] text-[#6b7280]" aria-hidden>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} aria-hidden />)}
        {days.map((d) => {
          const on = d.date === picked, look = d.look ? LOOKS[d.look] : null
          return (
            <button
              key={d.date} type="button" onClick={() => setPicked(d.date)} aria-pressed={on} title={`${d.label}: ${look?.name ?? "Not yet"}`}
              className={cn("flex aspect-square min-h-9 items-center justify-center rounded-[10px] text-[13px] font-semibold tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand", look?.cls ?? "border border-dashed border-[#9aa6b2] bg-white text-[#9aa6b2]", on && "ring-2 ring-ink ring-offset-1")}
            >
              <span aria-hidden>{Number(d.date.slice(8))}</span><span className="sr-only">{d.label}: {look?.name ?? "not yet"}</span>
            </button>
          )
        })}
      </div>
      <ul className="flex flex-wrap gap-x-3.5 gap-y-2 text-xs text-[#374151]">{shown.map((k) => <li key={k} className="flex items-center gap-1.5"><span aria-hidden className={cn("h-3 w-3 rounded", LOOKS[k].dot)} />{LOOKS[k].name}</li>)}</ul>
      {day && <p aria-live="polite" className="rounded-xl bg-[#f8fafb] px-3.5 py-3 text-sm leading-relaxed"><b className="font-semibold text-ink">{day.label}{day.look ? `. ${LOOKS[day.look].name}` : ""}</b><br /><span className="text-muted">{day.text}</span></p>}
    </div>
  )
}
