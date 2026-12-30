"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Clock, Sparkles } from "lucide-react"
import { mainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { RequiredMark } from "@/components/ui/required-mark"
import { cn } from "@/lib/utils"
import { updateGeneralSettings } from "@/server/actions/general"
import { SettingHead, Stepper, Switch } from "./parts"

type Values = { weeklyHours: number; timesheetMaxRows: number; aiEnabled: boolean }

export function GeneralForm({ orgSlug, initial }: { orgSlug: string; initial: Values }) {
  const router = useRouter()
  const [saved, setSaved] = useState(initial)
  const [weeklyHours, setWeeklyHours] = useState(String(initial.weeklyHours))
  const [rows, setRows] = useState(String(initial.timesheetMaxRows))
  const [aiEnabled, setAiEnabled] = useState(initial.aiEnabled)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  const hours = Number(weeklyHours)
  const maxRows = Number(rows)
  const changed = hours !== saved.weeklyHours || maxRows !== saved.timesheetMaxRows || aiEnabled !== saved.aiEnabled

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage(null)
    if (weeklyHours.trim() === "" || !Number.isFinite(hours) || hours < 1 || hours > 168) return setMessage({ ok: false, text: "Scheduled hours must be a number from 1 to 168" })
    if (rows.trim() === "" || !Number.isInteger(maxRows) || maxRows < 1 || maxRows > 50) return setMessage({ ok: false, text: "Entries on a day must be a whole number from 1 to 50" })
    start(async () => {
      const next = { weeklyHours: hours, timesheetMaxRows: maxRows, aiEnabled }
      const res = await updateGeneralSettings(orgSlug, next)
      if (!res.ok) return setMessage({ ok: false, text: res.message ?? "Something went wrong" })
      setSaved(next)
      setMessage({ ok: true, text: "Saved" })
      router.refresh()
    })
  }

  const undo = () => {
    setWeeklyHours(String(saved.weeklyHours))
    setRows(String(saved.timesheetMaxRows))
    setAiEnabled(saved.aiEnabled)
    setMessage(null)
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <section className="rounded-2xl border border-line bg-white p-5">
        <SettingHead icon={Clock} title="Timesheets" text="The working week, and how much one person can log in a day." />
        <div className="mt-4 divide-y divide-line rounded-xl border border-line">
          <Row title={<>Scheduled hours per week<RequiredMark /></>} text="The usual working week for one person. From 1 to 168 hours.">
            <Stepper id="weekly-hours" label="Scheduled hours per week" value={weeklyHours} onChange={setWeeklyHours} min={1} max={168} decimals />
            <span className="w-10 text-sm text-muted">hours</span>
          </Row>
          <Row title={<>Most entries on a day<RequiredMark /></>} text="The most rows one person can add to a timesheet for one day. From 1 to 50.">
            <Stepper id="max-rows" label="Most entries on a day" value={rows} onChange={setRows} min={1} max={50} />
            <span className="w-10 text-sm text-muted">rows</span>
          </Row>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-white p-5">
        <SettingHead icon={Sparkles} title="HR assistant" text="A chat assistant people in the workspace can ask HR questions.">
          <Switch id="ai-enabled" checked={aiEnabled} onChange={setAiEnabled} label="Switch the HR assistant on for this workspace" />
        </SettingHead>
        <div className={cn("mt-4 flex items-center gap-2 rounded-xl px-4 py-3 text-sm", aiEnabled ? "bg-emerald-50 text-emerald-800" : "bg-page text-muted")}>
          <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", aiEnabled ? "bg-emerald-500" : "bg-gray-400")} />
          {aiEnabled ? "On. Everyone in the workspace can use the assistant." : "Off. The assistant is hidden from everyone. Saved chats are kept."}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || !changed} className={mainBtn}>{pending ? "Saving..." : "Save changes"}</button>
        {changed && !pending && <button type="button" onClick={undo} className="text-sm font-medium text-muted hover:text-ink">Undo changes</button>}
        {!changed && !message && <span className="text-sm text-muted">No changes to save.</span>}
        <RunMessage message={message} />
      </div>
    </form>
  )
}

function Row({ title, text, children }: { title: React.ReactNode; text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-xs text-muted">{text}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  )
}
