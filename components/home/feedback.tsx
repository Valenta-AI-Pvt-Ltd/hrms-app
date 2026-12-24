"use client"

import { useState, type FormEvent } from "react"
import { ChevronDown, Heart, Inbox, Lightbulb, Lock, MessageSquareHeart, SendHorizontal } from "lucide-react"
import { Delete } from "@/components/home/feeds"
import { Avatar } from "@/components/ui/avatar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { FEEDBACK_KINDS } from "@/lib/feedback"
import { cn } from "@/lib/utils"
import { deleteFeedback, sendFeedback } from "@/server/actions/feeds"
import type { Colleague, FeedbackRow } from "@/server/feedback"

const MAX = 2000
const field = "mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"

const KIND_LOOK: Record<string, { icon: typeof Heart; chip: string; tile: string; hint: string; placeholder: string }> = {
  appreciation: {
    icon: Heart,
    chip: "bg-brand-tint text-brand ring-brand-light/60",
    tile: "bg-brand text-white",
    hint: "Say thanks for something they did",
    placeholder: "What did they do well, and how did it help?",
  },
  suggestion: {
    icon: Lightbulb,
    chip: "bg-amber-50 text-amber-800 ring-amber-200",
    tile: "bg-amber-500 text-white",
    hint: "Share an idea to do better",
    placeholder: "What could be done differently next time?",
  },
}
const lookOf = (label: string) => KIND_LOOK[Object.keys(FEEDBACK_KINDS).find((k) => FEEDBACK_KINDS[k as keyof typeof FEEDBACK_KINDS] === label) ?? "appreciation"]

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
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <form onSubmit={send} aria-label="Give feedback" className="space-y-5 rounded-2xl border border-brand-light/40 bg-white p-5 motion-safe:animate-rise xl:sticky xl:top-20">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-ink text-white" aria-hidden>
            <MessageSquareHeart className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-ink">Give feedback</h2>
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <Lock className="h-3.5 w-3.5 flex-shrink-0" aria-hidden /> Private: only you and they can read it
            </p>
          </div>
        </div>

        <label className="block text-sm font-medium text-ink">
          Colleague <span className="text-red-500">*</span>
          <span className="relative block">
            <select required value={toId} onChange={(e) => setToId(e.target.value)} className={cn(field, "h-11 appearance-none pr-10", !toId && "text-gray-400")}>
              <option value="">Choose a colleague</option>
              {people.map((p) => <option key={p.id} value={p.id} className="text-ink">{p.name} ({p.code})</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 mt-[3px] h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          </span>
        </label>

        <fieldset>
          <legend className="text-sm font-medium text-ink">Kind <span className="text-red-500">*</span></legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {Object.entries(FEEDBACK_KINDS).map(([k, label]) => {
              const look = KIND_LOOK[k] ?? KIND_LOOK.appreciation
              const Icon = look.icon
              const on = kind === k
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setKind(k)}
                  className={cn("flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors", on ? "border-brand bg-brand-tint/50 ring-1 ring-brand" : "border-line bg-white hover:border-brand-light hover:bg-page/60")}
                >
                  <span className={cn("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg transition-colors", on ? look.tile : "bg-page text-muted")} aria-hidden>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{label}</span>
                    <span className="block text-xs leading-snug text-muted">{look.hint}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>

        <label className="block text-sm font-medium text-ink">
          <span className="flex items-baseline justify-between gap-2">
            <span>Feedback <span className="text-red-500">*</span></span>
            <span className="text-xs font-normal tabular-nums text-muted">{text.length}/{MAX}</span>
          </span>
          <textarea required rows={4} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder={(KIND_LOOK[kind] ?? KIND_LOOK.appreciation).placeholder} className={cn(field, "resize-y py-2.5 font-normal")} />
        </label>

        <div className="space-y-3">
          <button type="submit" disabled={pending} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-sm shadow-brand/30 hover:bg-brand-dark disabled:opacity-60">
            <SendHorizontal className="h-4 w-4" aria-hidden /> {pending ? "Sending…" : "Send feedback"}
          </button>
          <RunMessage message={message} />
        </div>
      </form>

      <section aria-label="Feedback list" className="overflow-hidden rounded-2xl border border-brand-light/40 bg-white motion-safe:animate-rise" style={{ animationDelay: "80ms" }}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Your feedback</h2>
            <p className="text-xs text-muted">{received.length} received · {given.length} given</p>
          </div>
          <div role="group" aria-label="Show" className="inline-flex rounded-xl border border-line bg-white p-1">
            {([["received", "Received", received.length], ["given", "Given", given.length]] as const).map(([id, label, n]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm transition-colors", view === id ? "bg-ink font-semibold text-white" : "font-medium text-muted hover:text-ink")}>
                {label}
                <span className={cn("rounded-full px-1.5 text-[11px] font-semibold tabular-nums", view === id ? "bg-white/15 text-white" : "bg-page text-muted")}>{n}</span>
              </button>
            ))}
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden>
              <Inbox className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-medium text-ink">{view === "received" ? "No feedback received yet" : "You have not given feedback yet"}</p>
            <p className="mt-1 text-sm text-muted">{view === "received" ? "When a colleague sends you feedback, it shows here." : "Thank a colleague or share an idea using the form."}</p>
          </div>
        ) : (
          <ul className="space-y-3 p-4 sm:p-5">
            {rows.map((r, i) => {
              const look = lookOf(r.kind)
              const Icon = look.icon
              return (
                <li key={r.id} className="group flex items-start gap-3 motion-safe:animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                  <Avatar name={r.person} image={r.image} className="h-10 w-10 text-xs" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-semibold text-ink">{view === "given" ? `To ${r.person}` : r.person}</span>
                      <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", look.chip)}>
                        <Icon className="h-3 w-3" aria-hidden /> {r.kind}
                      </span>
                      <span className="text-xs text-muted">{r.at}</span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-line break-words rounded-2xl rounded-tl-md bg-page/80 px-4 py-3 text-sm leading-relaxed text-ink">{r.message}</p>
                  </div>
                  {view === "given" && <Delete label={`Delete feedback for ${r.person}`} pending={pending} onDelete={() => run(() => deleteFeedback(orgSlug, r.id))} />}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
