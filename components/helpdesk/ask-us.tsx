"use client"

import { createElement, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowRight, Inbox, LifeBuoy, MessageCircleQuestion, Plus, Search, Send, X } from "lucide-react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { raiseCaseAction } from "@/server/actions/helpdesk-cases"
import type { CategoryCard } from "@/server/helpdesk-cases"
import { catIcon } from "./cat-icons"
import { RequiredMark } from "@/components/ui/required-mark"

// With no active categories, a request can still be raised; it is saved as a general one
const GENERAL: CategoryCard = { id: "", name: "General request", description: "", icon: "HelpCircle", active: true, order: 0, tickets: 0 }

export function AskUs({ orgSlug, categories, isHr }: { orgSlug: string; categories: CategoryCard[]; isHr: boolean }) {
  const router = useRouter()
  const [q, setQ] = useState("")
  const [raising, setRaising] = useState<CategoryCard | null>(null)

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-ink via-[#123446] to-brand px-5 py-9 text-center text-white sm:px-8 sm:py-12">
        <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/5" />
        <span aria-hidden className="pointer-events-none absolute -bottom-16 -left-10 h-56 w-56 rounded-full bg-white/5" />
        <span className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15" aria-hidden><MessageCircleQuestion className="h-6 w-6" /></span>
        <h2 className="relative mt-4 text-2xl font-semibold sm:text-3xl">Got a question?</h2>
        <p className="relative mt-1 text-sm text-brand-light">Search the answers first, or pick a topic below to ask us</p>
        <form
          className="relative mx-auto mt-6 flex max-w-2xl flex-col gap-2 rounded-2xl bg-white p-2 shadow-lg shadow-black/10 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault()
            router.push(`/${orgSlug}/helpdesk/faq${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`)
          }}
        >
          <span className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-muted" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search FAQs, e.g. leave balance, payslip" aria-label="Search FAQs" className="h-11 w-full rounded-xl bg-transparent pl-11 pr-3 text-sm text-ink placeholder:text-gray-400 focus:outline-none" />
          </span>
          <button type="submit" className={cn(mainBtn, "h-11 gap-2 px-6")}><Search className="h-4 w-4" aria-hidden /> Search</button>
        </form>
      </section>

      {categories.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><LifeBuoy className="h-5 w-5" /></span>
          <p className="mt-3 text-[15px] font-semibold text-ink">No categories yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            {isHr
              ? "Add Ask Us categories from the Manage tab. Each one becomes a card people raise a request from. Until then, people can raise a general request."
              : "You can still raise a general request, and HR will get back to you."}
          </p>
          <button type="button" onClick={() => setRaising(GENERAL)} className={cn(mainBtn, "mt-5 gap-1.5")}><Plus className="h-4 w-4" aria-hidden /> Raise a request</button>
        </div>
      ) : (
        <section aria-labelledby="ask-topics" className="space-y-3">
          <div>
            <h2 id="ask-topics" className="text-lg font-semibold text-ink">What do you need help with?</h2>
            <p className="text-[13px] text-muted">Pick a topic and tell us what you need. The right team picks it up.</p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {categories.map((c, i) => {
              const Icon = catIcon(c.icon)
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => setRaising(c)} className="group flex h-full w-full items-start gap-4 rounded-2xl border border-line bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-brand-light hover:shadow-md sm:p-5">
                    <span className={cn("flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl", TILES[i % TILES.length])} aria-hidden><Icon className="h-5 w-5" /></span>
                    <span className="flex min-w-0 flex-1 flex-col self-stretch">
                      <span className="text-[15px] font-semibold text-ink">{c.name}</span>
                      {c.description && <span className="mt-0.5 text-[13px] leading-relaxed text-muted">{c.description}</span>}
                      <span className="mt-auto inline-flex items-center gap-1 pt-3 text-[13px] font-semibold text-brand">
                        Ask Us <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" aria-hidden />
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <div className="flex flex-col items-start gap-3 rounded-2xl border border-line bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-page text-ink" aria-hidden><Inbox className="h-5 w-5" /></span>
          <div>
            <p className="text-sm font-semibold text-ink">Already asked something?</p>
            <p className="text-[13px] text-muted">See the answer and the status in My Requests.</p>
          </div>
        </div>
        <Link href={`/${orgSlug}/helpdesk/requests`} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-semibold text-ink hover:border-brand hover:text-brand">
          My Requests <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>

      {raising && <RaiseCase orgSlug={orgSlug} category={raising} onClose={() => setRaising(null)} onDone={(id) => router.push(`/${orgSlug}/helpdesk/${id}`)} />}
    </div>
  )
}

const TILES = ["bg-brand-tint text-brand", "bg-violet-50 text-violet-700", "bg-emerald-50 text-emerald-700", "bg-amber-50 text-amber-700", "bg-sky-50 text-sky-700", "bg-rose-50 text-rose-700"]

function RaiseCase({ orgSlug, category, onClose, onDone }: { orgSlug: string; category: CategoryCard; onClose: () => void; onDone: (id: string) => void }) {
  const { pending, message, run } = useRun()
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    run(async () => {
      const r = await raiseCaseAction(orgSlug, { categoryId: category.id, title, description })
      if (r.ok && r.id) onDone(r.id)
      return r
    })
  }

  return (
    <Panel title="Ask Us" onClose={onClose} busy={pending}>
      <form className="space-y-4" onSubmit={submit}>
        <div className="-mt-1 flex items-center gap-3 rounded-2xl bg-page/70 p-3">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-white text-brand ring-1 ring-line" aria-hidden>{createElement(catIcon(category.icon), { className: "h-5 w-5" })}</span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">{category.name}</p>
            <p className="text-xs text-muted">{category.description || "HR will get back to you"}</p>
          </div>
        </div>
        <Field label={<>Subject<RequiredMark /></>}>
          <input required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A short summary of your request" className={fieldCls} />
        </Field>
        <Field label={<>Describe your request<RequiredMark /></>}>
          <textarea required minLength={5} maxLength={2000} rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add dates, amounts or anything that helps us answer quickly" className={cn(fieldCls, "h-auto py-2.5")} />
          <span className="mt-1 block text-right text-[11px] tabular-nums text-muted">{description.length}/2000</span>
        </Field>
        <RunMessage message={message} />
        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={pending} className={cn(plainBtn, "gap-1.5")}><X className="h-4 w-4" aria-hidden /> Cancel</button>
          <button type="submit" disabled={pending} className={cn(mainBtn, "gap-1.5")}><Send className="h-4 w-4" aria-hidden /> {pending ? "Sending…" : "Raise request"}</button>
        </div>
      </form>
    </Panel>
  )
}
