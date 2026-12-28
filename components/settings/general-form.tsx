"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { updateGeneralSettings } from "@/server/actions/general"

const inputCls = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-ink"

export function GeneralForm({
  orgSlug,
  initial,
}: {
  orgSlug: string
  initial: { weeklyHours: number; timesheetMaxRows: number; categories: string; aiEnabled: boolean }
}) {
  const router = useRouter()
  const [weeklyHours, setWeeklyHours] = useState(String(initial.weeklyHours))
  const [rows, setRows] = useState(String(initial.timesheetMaxRows))
  const [categories, setCategories] = useState(initial.categories)
  const [aiEnabled, setAiEnabled] = useState(initial.aiEnabled)
  const [message, setMessage] = useState("")
  const [done, setDone] = useState("")
  const [pending, start] = useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage("")
    setDone("")
    const hours = Number(weeklyHours)
    const maxRows = Number(rows)
    if (weeklyHours.trim() === "" || !Number.isFinite(hours)) return setMessage("Weekly hours must be a number")
    if (rows.trim() === "" || !Number.isFinite(maxRows)) return setMessage("Timesheet rows must be a number")
    start(async () => {
      const res = await updateGeneralSettings(orgSlug, {
        weeklyHours: hours,
        timesheetMaxRows: maxRows,
        helpdeskCategories: categories.split("\n"),
        aiEnabled,
      })
      if (!res.ok) {
        setMessage(res.message ?? "Something went wrong")
        return
      }
      setDone("Saved")
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
      <section className="rounded-2xl border border-line bg-white">
        <h2 className="border-b border-line px-5 py-4 text-base font-semibold text-ink">Timesheets</h2>
        <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="text-muted">Scheduled hours per week (1 to 168)<RequiredMark /></span>
            <input className={inputCls} inputMode="decimal" value={weeklyHours} onChange={(e) => setWeeklyHours(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="text-muted">Most entries on a day (1 to 50)<RequiredMark /></span>
            <input className={inputCls} inputMode="numeric" value={rows} onChange={(e) => setRows(e.target.value)} />
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-white">
        <h2 className="border-b border-line px-5 py-4 text-base font-semibold text-ink">Help desk categories</h2>
        <div className="px-5 py-5">
          <label className="block text-sm">
            <span className="text-muted">One category per line (1 to 30, each up to 40 characters, no repeats)<RequiredMark /></span>
            <textarea className={inputCls} rows={7} value={categories} onChange={(e) => setCategories(e.target.value)} />
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-white">
        <h2 className="border-b border-line px-5 py-4 text-base font-semibold text-ink">HR assistant</h2>
        <div className="px-5 py-5">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={aiEnabled} onChange={(e) => setAiEnabled(e.target.checked)} />
            Switch the HR assistant on for this workspace
          </label>
          <p className="mt-2 text-xs text-muted">Turning it off hides the assistant from everyone. Saved chats are kept.</p>
        </div>
      </section>

      {message && (
        <p role="alert" className="text-sm text-red-600">
          {message}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-green-700">
          {done}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Saving..." : "Save changes"}
      </button>
    </form>
  )
}