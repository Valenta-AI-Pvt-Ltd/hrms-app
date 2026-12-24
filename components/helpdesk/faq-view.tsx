"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowRight, BookOpen, ChevronDown, MessageCircleQuestion, Search, X } from "lucide-react"
import { faqMatches } from "@/lib/helpdesk-cases"
import { cn } from "@/lib/utils"
import type { FaqItem } from "@/server/helpdesk-cases"

export function FaqView({ orgSlug, faqs, initialQuery = "" }: { orgSlug: string; faqs: FaqItem[]; initialQuery?: string }) {
  const [q, setQ] = useState(initialQuery)
  const [topic, setTopic] = useState("")
  const [open, setOpen] = useState<string | null>(null)
  const topics = useMemo(() => [...new Set(faqs.map((f) => f.category).filter((c): c is string => !!c))].sort(), [faqs])
  const shown = useMemo(() => faqs.filter((f) => faqMatches(q, f) && (!topic || f.category === topic)), [faqs, q, topic])

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-line bg-white p-3 sm:p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative block w-full sm:max-w-md">
            <span className="sr-only">Search FAQs</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search questions and answers"
              className="h-10 w-full rounded-xl border border-line bg-page/60 pl-9 pr-9 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label="Clear the search" className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-page hover:text-ink">
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </label>
          <p className="text-[13px] text-muted" aria-live="polite">
            <b className="font-semibold text-ink">{shown.length}</b> of {faqs.length} {faqs.length === 1 ? "answer" : "answers"}
          </p>
        </div>
        {topics.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Topic">
            {["", ...topics].map((t) => (
              <button
                key={t || "all"}
                type="button"
                aria-pressed={topic === t}
                onClick={() => setTopic(t)}
                className={cn("h-8 rounded-full border px-3.5 text-[13px] font-semibold transition", topic === t ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-brand-light")}
              >
                {t || "All topics"}
              </button>
            ))}
          </div>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><BookOpen className="h-5 w-5" /></span>
          <p className="mt-3 text-[15px] font-semibold text-ink">{faqs.length === 0 ? "No FAQs yet" : "No FAQs match your search"}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">{faqs.length === 0 ? "HR can add answers from the Manage tab." : "Try another word or topic, or ask us below."}</p>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
          {shown.map((f, i) => {
            const isOpen = open === f.id
            return (
              <li key={f.id} className={cn("transition-colors", isOpen && "bg-brand-tint/30")}>
                <h3>
                  <button type="button" aria-expanded={isOpen} aria-controls={`faq-${f.id}`} onClick={() => setOpen(isOpen ? null : f.id)} className="group flex w-full items-start gap-3.5 px-4 py-4 text-left sm:px-5">
                    <span className={cn("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums transition", isOpen ? "bg-brand text-white" : "bg-page text-muted group-hover:text-ink")} aria-hidden>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1 pt-1">
                      <span className="block text-[15px] font-semibold leading-snug text-ink">{f.question}</span>
                      {!isOpen && <span className="mt-1 line-clamp-1 text-[13px] text-muted">{f.answer}</span>}
                    </span>
                    <span className={cn("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full transition", isOpen ? "bg-white text-brand" : "text-muted group-hover:bg-page")} aria-hidden>
                      <ChevronDown className={cn("h-4.5 w-4.5 transition-transform", isOpen && "rotate-180")} />
                    </span>
                  </button>
                </h3>
                {isOpen && (
                  <div id={`faq-${f.id}`} className="pb-5 pl-[3.875rem] pr-5 sm:pl-[4.125rem]">
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{f.answer}</p>
                    {f.category && <span className="mt-3 inline-block rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-muted ring-1 ring-line">{f.category}</span>}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <div className="flex flex-col items-start gap-3 rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand p-5 text-white sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15" aria-hidden><MessageCircleQuestion className="h-5 w-5" /></span>
          <div>
            <p className="text-sm font-semibold">Didn&apos;t find your answer?</p>
            <p className="text-[13px] text-brand-light">Ask us and the right team will get back to you.</p>
          </div>
        </div>
        <Link href={`/${orgSlug}/helpdesk`} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-ink hover:bg-brand-tint">
          Ask Us <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </div>
  )
}
