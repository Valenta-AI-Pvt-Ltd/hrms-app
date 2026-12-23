"use client"

import { useState, type FormEvent } from "react"
import { Delete } from "@/components/home/feeds"
import { Avatar } from "@/components/ui/avatar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { FEEDBACK_KINDS } from "@/lib/feedback"
import { cn } from "@/lib/utils"
import { deleteFeedback, sendFeedback } from "@/server/actions/feeds"
import type { Colleague, FeedbackRow } from "@/server/feedback"
import { RequiredMark } from "@/components/ui/required-mark"

const card = "rounded-xl border border-line bg-white"
const field = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-ink"

export function Feedback({ orgSlug, people, received, given }: { orgSlug: string; people: Colleague[]; received: FeedbackRow[]; given: FeedbackRow[] }) {
  const [view, setView] = useState<"received" | "given">("received")
  const [toId, setToId] = useState("")
  const [kind, setKind] = useState("appreciation")
  const [text, setText] = useState("")
  const { pending, message, run } = useRun()
  const rows = view === "received" ? received : given
  const send = (e: FormEvent) => {
    e.preventDefault()
    run(() => sendFeedback(orgSlug, { toId, kind, message: text }), () => {
      setText("")
      setToId("")
      setView("given")
    })
  }
  return (
    <div className="space-y-4">
      <form onSubmit={send} aria-label="Give feedback" className={cn(card, "space-y-4 p-4 sm:p-5")}>
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Give feedback</h2>
          <p className="text-sm text-muted">Only you and the person you choose can read it.</p>
          <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm text-muted">
            Colleague<RequiredMark />
            <select required value={toId} onChange={(e) => setToId(e.target.value)} className={field}>
              <option value="">Choose</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
            </select>
          </label>
          <label className="text-sm text-muted">
            Kind<RequiredMark />
            <select value={kind} onChange={(e) => setKind(e.target.value)} className={field}>
              {Object.entries(FEEDBACK_KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
        </div>
        <label className="block text-sm text-muted">
          Feedback<RequiredMark />
          <textarea required rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} className={field} />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} className="h-9 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">{pending ? "Sending…" : "Send feedback"}</button>
          <RunMessage message={message} />
        </div>
      </form>

      <section aria-label="Feedback list" className={card}>
        <div role="group" aria-label="Show" className="flex gap-1 border-b border-line p-2">
          {([["received", `Received (${received.length})`], ["given", `Given (${given.length})`]] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={cn("h-9 rounded-lg px-3 text-sm", view === id ? "bg-brand-tint font-semibold text-brand-dark" : "font-medium text-muted hover:bg-page")}>
              {label}
            </button>
          ))}
        </div>
        {rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">{view === "received" ? "No feedback received yet." : "You have not given feedback yet."}</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex items-start gap-3 p-4">
                <Avatar name={r.person} image={r.image} className="h-9 w-9 text-xs" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink"><span className="font-semibold">{r.person}</span> <span className="text-xs text-muted">· {r.kind} · {r.at}</span></p>
                  <p className="mt-1 whitespace-pre-line break-words text-sm text-ink">{r.message}</p>
                </div>
                {view === "given" && <Delete label={`Delete feedback for ${r.person}`} pending={pending} onDelete={() => run(() => deleteFeedback(orgSlug, r.id))} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
