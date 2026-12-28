"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { MAX_REVIEW_ROWS } from "@/lib/it-assets"
import { addReview } from "@/server/actions/it-assets"
import { Field, fieldCls, FormButtons, mainBtn, Panel, Saved } from "./panel"
import { PersonPicker, type Picked } from "./person-picker"

type Line = { key: number; person: Picked; items: string; issues: string; score: string; days: string; done: boolean }
const emptyLine = (key: number): Line => ({ key, person: null, items: "", issues: "", score: "", days: "", done: false })
const NUMBERS = [
  { key: "items", label: "Items checked", max: 10000 },
  { key: "issues", label: "Issues found", max: 10000 },
  { key: "score", label: "Score (0–100)", max: 100 },
  { key: "days", label: "Days since login", max: 10000 },
] as const
const COLS = "grid-cols-2 gap-3 md:grid-cols-[minmax(12rem,1fr)_6.5rem_6.5rem_6.5rem_7.5rem_7rem_2.5rem] md:items-center"

/** Only HR. One review day with the results of one or more people. */
export function AddReview({ orgSlug, today }: { orgSlug: string; today: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${mainBtn} inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap sm:flex-none`}><Plus className="h-4 w-4" aria-hidden /> Add review</button>
      {open && <ReviewForm orgSlug={orgSlug} today={today} onClose={() => setOpen(false)} />}
    </>
  )
}

function ReviewForm({ orgSlug, today, onClose }: { orgSlug: string; today: string; onClose: () => void }) {
  const { pending, message, run } = useRun()
  const [date, setDate] = useState(today)
  const [lines, setLines] = useState([emptyLine(0)])
  const [done, setDone] = useState("")
  const change = (key: number, c: Partial<Line>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...c } : l)))

  async function save() {
    if (lines.some((l) => !l.person)) return { ok: false, message: "Choose each person from the list" }
    const checks = lines.map((l) => ({
      employeeId: l.person!.id,
      itemsChecked: Number(l.items),
      issuesFound: Number(l.issues),
      score: Number(l.score),
      daysSinceLogin: l.days === "" ? null : Number(l.days),
      actionDone: l.done,
    }))
    const r = await addReview(orgSlug, date, checks)
    if (r.ok) setDone(r.message ?? "Review saved.")
    return r
  }

  return (
    <Panel wide title="Add review" busy={pending} onClose={onClose}>
      {done ? (
        <Saved text={done} onClose={onClose} />
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            run(save)
          }}
        >
          <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
          <div className="sm:w-56">
            <Field label={<>Review date<RequiredMark /></>}>
              <input type="date" required max={today} value={date} onChange={(e) => setDate(e.target.value)} className={fieldCls} />
            </Field>
          </div>
          <p className="text-[13px] text-muted">To add people to an earlier review, choose its date. A person who is already in that review gets the new results.</p>
          <div className="space-y-3">
            <div aria-hidden className={`${COLS} hidden text-xs font-semibold text-muted md:grid`}>
              <span>Employee<RequiredMark /></span>
              {NUMBERS.map((n) => (
                <span key={n.key}>{n.label}{n.key !== "days" && <RequiredMark />}</span>
              ))}
              <span>Action taken</span>
            </div>
            {lines.map((l, i) => (
              <div key={l.key} role="group" aria-label={`Person ${i + 1}`} className={`grid ${COLS} rounded-xl border border-line p-3 md:border-0 md:p-0`}>
                <div className="col-span-2 md:col-span-1">
                  <PersonPicker hideLabel required label="Employee" placeholder="Type a name" value={l.person} onChange={(person) => change(l.key, { person })} />
                </div>
                {NUMBERS.map((n) => (
                  <label key={n.key} className="block text-xs font-semibold text-muted">
                    <span className="md:sr-only">{n.label}{n.key !== "days" && <RequiredMark />}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={n.max}
                      step={1}
                      required={n.key !== "days"}
                      value={l[n.key]}
                      onChange={(e) => change(l.key, { [n.key]: e.target.value })}
                      className={`${fieldCls} md:mt-0`}
                    />
                  </label>
                ))}
                <label className="block text-xs font-semibold text-muted">
                  <span className="md:sr-only">Action taken</span>
                  <select value={l.done ? "Done" : "Pending"} onChange={(e) => change(l.key, { done: e.target.value === "Done" })} className={`${fieldCls} px-2 md:mt-0`}>
                    <option>Pending</option>
                    <option>Done</option>
                  </select>
                </label>
                <button
                  type="button"
                  disabled={lines.length === 1}
                  onClick={() => setLines(lines.filter((x) => x.key !== l.key))}
                  aria-label={`Remove person ${i + 1}`}
                  className="flex h-10 w-10 items-center justify-center self-end rounded-lg text-muted hover:bg-page disabled:opacity-30"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            disabled={lines.length >= MAX_REVIEW_ROWS}
            onClick={() => setLines([...lines, emptyLine(lines[lines.length - 1].key + 1)])}
            className="inline-flex h-9 items-center gap-1.5 text-sm font-semibold text-brand hover:underline disabled:opacity-60"
          >
            <Plus className="h-4 w-4" aria-hidden /> Add another person
          </button>
          <RunMessage message={message} onlyErrors />
          <FormButtons pending={pending} label="Save review" onClose={onClose} />
        </form>
      )}
    </Panel>
  )
}
