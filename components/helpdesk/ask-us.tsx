"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Search } from "lucide-react"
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
    <div className="space-y-8">
      <section className="rounded-2xl border border-line bg-white px-6 py-10 text-center">
        <h2 className="text-2xl font-semibold text-ink">Got a question?</h2>
        <p className="mt-1 text-sm text-muted">Find your answers here</p>
        <form
          className="mx-auto mt-6 flex max-w-2xl gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            router.push(`/${orgSlug}/helpdesk/faq${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`)
          }}
        >
          <span className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search FAQs" aria-label="Search FAQs" className={cn(fieldCls, "mt-0 h-11 pl-10")} />
          </span>
          <button type="submit" className={cn(mainBtn, "h-11")}>Search</button>
        </form>
      </section>

      {categories.length === 0 ? (
        <div className="rounded-2xl border border-line bg-white px-6 py-14 text-center">
          <p className="text-[15px] font-semibold text-ink">No categories yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            {isHr
              ? "Add Ask Us categories from the Manage tab. Each one becomes a card people raise a request from. Until then, people can raise a general request."
              : "You can still raise a general request, and HR will get back to you."}
          </p>
          <button type="button" onClick={() => setRaising(GENERAL)} className={cn(mainBtn, "mt-5 h-9 px-4 text-[13px]")}>Raise a request</button>
        </div>
      ) : (
        <section aria-label="Ask us about" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => {
            const Icon = catIcon(c.icon)
            return (
              <div key={c.id} className="flex flex-col rounded-2xl border border-line bg-white p-5">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Icon className="h-5 w-5" /></span>
                <h3 className="mt-4 text-[15px] font-semibold text-ink">{c.name}</h3>
                {c.description && <p className="mt-1 flex-1 text-[13px] text-muted">{c.description}</p>}
                <div className={cn(c.description ? "mt-4" : "mt-4 flex-1 content-end")}>
                  <button type="button" onClick={() => setRaising(c)} className={cn(mainBtn, "h-9 px-4 text-[13px]")}>Ask Us</button>
                </div>
              </div>
            )
          })}
        </section>
      )}

      {raising && <RaiseCase orgSlug={orgSlug} category={raising} onClose={() => setRaising(null)} onDone={(id) => router.push(`/${orgSlug}/helpdesk/${id}`)} />}
    </div>
  )
}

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
    <Panel title={`Ask Us · ${category.name}`} onClose={onClose} busy={pending}>
      <form className="space-y-4" onSubmit={submit}>
        {category.description && <p className="-mt-2 text-[13px] text-muted">{category.description}</p>}
        <Field label={<>Subject<RequiredMark /></>}>
          <input required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A short summary of your request" className={fieldCls} />
        </Field>
        <Field label={<>Describe your request<RequiredMark /></>}>
          <textarea required minLength={5} maxLength={2000} rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add dates, amounts or anything that helps us answer quickly" className={cn(fieldCls, "h-auto py-2")} />
        </Field>
        <RunMessage message={message} />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={pending} className={plainBtn}>Cancel</button>
          <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Sending…" : "Raise request"}</button>
        </div>
      </form>
    </Panel>
  )
}
