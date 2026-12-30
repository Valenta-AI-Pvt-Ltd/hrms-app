"use client"

import { useState } from "react"
import { fieldCls, mainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { saveAnalyticsSettings } from "@/server/actions/analytics"

export function AnalyticsSettings({ orgSlug, saved, today }: { orgSlug: string; saved: { lateAfterMinutes: number; historyStart: string }; today: string }) {
  const { pending, message, run } = useRun()
  const [late, setLate] = useState(String(saved.lateAfterMinutes))
  const [start, setStart] = useState(saved.historyStart)
  const minutes = Number(late)
  const wrong = late.trim() === "" || !Number.isInteger(minutes) || minutes < 0 || minutes > 240
  return (
    <form className="space-y-5 rounded-2xl border border-line bg-white p-5 sm:p-[22px]" onSubmit={(e) => { e.preventDefault(); run(() => saveAnalyticsSettings(orgSlug, { lateAfterMinutes: minutes, historyStart: start })) }}>
      <div><h2 className="text-[17px] font-bold text-ink">Analytics settings</h2><p className="mt-1 text-sm text-muted">These change how figures are counted for everyone.</p></div>
      <label className="block text-[13px] font-semibold text-ink">
        Late after (minutes)
        <input inputMode="numeric" value={late} onChange={(e) => setLate(e.target.value)} aria-invalid={wrong} className={fieldCls} />
        <span className="mt-1.5 block text-xs font-normal text-muted">A check-in counts as late, and a check-out as early, when it is more than this many minutes away from the shift. It changes the figures only, not anybody’s attendance or pay.</span>
      </label>
      <label className="block text-[13px] font-semibold text-ink">
        Records are complete since
        <input type="date" value={start} max={today} onChange={(e) => setStart(e.target.value)} className={fieldCls} />
        <span className="mt-1.5 block text-xs font-normal text-muted">Everyone who left since this day is in the system. Headcount is not shown before it, because it would be too low. Leave it empty if you are not sure.</span>
      </label>
      {wrong && <p role="alert" className="text-sm text-red-600">Minutes must be a whole number from 0 to 240</p>}
      <RunMessage message={message} />
      <button type="submit" disabled={pending || wrong} className={mainBtn}>{pending ? "Saving…" : "Save"}</button>
    </form>
  )
}
