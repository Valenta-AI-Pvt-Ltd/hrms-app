"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { RequiredMark } from "@/components/ui/required-mark"
import { createGoal, updateGoal } from "@/server/actions/goals"

export type GoalFormValues = {
  title: string
  description: string
  target: string
  unit: string
  dueDate: string
}

const BLANK: GoalFormValues = { title: "", description: "", target: "", unit: "", dueDate: "" }
const inputCls =
  "mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"

export function GoalForm({
  orgSlug,
  goalId,
  initial,
  onDone,
  onCancel,
}: {
  orgSlug: string
  goalId?: string
  initial?: GoalFormValues
  onDone?: () => void // called after a goal is added or saved
  onCancel?: () => void // shows a Cancel button (used in the dialog)
}) {
  const router = useRouter()
  const [form, setForm] = useState<GoalFormValues>(initial ?? BLANK)
  const [message, setMessage] = useState("")
  const [done, setDone] = useState("")
  const [pending, start] = useTransition()
  const editing = !!goalId

  const set = (k: keyof GoalFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage("")
    setDone("")
    const t = form.target.trim()
    const target = t === "" ? null : Number(t)
    if (target !== null && !Number.isFinite(target)) {
      setMessage("The target must be a number")
      return
    }
    const input = {
      title: form.title,
      description: form.description,
      targetValue: target,
      unit: form.unit,
      dueDate: form.dueDate,
    }
    start(async () => {
      const res = goalId ? await updateGoal(orgSlug, goalId, input) : await createGoal(orgSlug, input)
      if (!res.ok) {
        setMessage(res.message ?? "Something went wrong")
        return
      }
      setDone(editing ? "Goal saved" : "Goal added")
      if (!editing) setForm(BLANK)
      router.refresh()
      onDone?.()
    })
  }

  return (
    <form onSubmit={submit} className="space-y-4 text-left">
      <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
      <label className="block text-sm">
        <span className="text-xs font-medium text-muted">Goal<RequiredMark /></span>
        <input className={inputCls} value={form.title} onChange={set("title")} maxLength={120} required placeholder="For example: Launch 10 HR bots" />
      </label>
      <label className="block text-sm">
        <span className="text-xs font-medium text-muted">Description</span>
        <textarea className={inputCls} rows={3} maxLength={2000} placeholder="Why it matters and how you will get there" value={form.description} onChange={set("description")} />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">
          <span className="text-xs font-medium text-muted">Target</span>
          <input className={inputCls} inputMode="decimal" value={form.target} onChange={set("target")} placeholder="For example 10" />
        </label>
        <label className="block text-sm">
          <span className="text-xs font-medium text-muted">Unit</span>
          <input className={inputCls} maxLength={30} value={form.unit} onChange={set("unit")} placeholder="For example bots" />
        </label>
        <label className="block text-sm">
          <span className="text-xs font-medium text-muted">Due date</span>
          <input type="date" className={inputCls} value={form.dueDate} onChange={set("dueDate")} />
        </label>
      </div>
      {message && <div role="alert" className="text-sm text-red-600">{message}</div>}
      {done && <div role="status" className="text-sm text-green-700">{done}</div>}
      <div className={onCancel ? "-mx-5 -mb-5 flex justify-end gap-2 border-t border-line bg-page/60 px-5 py-4 sm:-mx-6 sm:-mb-6 sm:px-6" : "flex"}>
        {onCancel && (
          <button type="button" onClick={onCancel} className="h-11 rounded-lg border border-gray-300 bg-white px-5 text-sm font-semibold text-ink hover:bg-page">
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={pending}
          className="h-11 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
        >
          {pending ? "Saving..." : editing ? "Save changes" : "Add goal"}
        </button>
      </div>
    </form>
  )
}