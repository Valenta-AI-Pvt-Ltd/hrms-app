"use client"

import { useMemo, useState } from "react"
import { ChevronDown, Search } from "lucide-react"
import { fieldCls } from "@/components/it-assets/panel"
import { faqMatches } from "@/lib/helpdesk-cases"
import { cn } from "@/lib/utils"
import type { FaqItem } from "@/server/helpdesk-cases"

export function FaqView({ faqs, initialQuery = "" }: { faqs: FaqItem[]; initialQuery?: string }) {
  const [q, setQ] = useState(initialQuery)
  const [open, setOpen] = useState<string | null>(null)
  const shown = useMemo(() => faqs.filter((f) => faqMatches(q, f)), [faqs, q])

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <label className="relative block w-full sm:w-80">
          <span className="sr-only">Search FAQs</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search FAQs" className={cn(fieldCls, "mt-0 pl-10")} />
        </label>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-2xl border border-line bg-white px-6 py-14 text-center">
          <p className="text-[15px] font-semibold text-ink">{faqs.length === 0 ? "No FAQs yet" : "No FAQs match your search"}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">{faqs.length === 0 ? "HR can add answers from the Manage tab." : "Try another word, or raise a request from Ask Us."}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((f) => {
            const isOpen = open === f.id
            return (
              <li key={f.id} className="rounded-2xl border border-line bg-white">
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : f.id)} className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left">
                  <span>
                    <span className="block text-[15px] font-semibold text-ink">{f.question}</span>
                    {!isOpen && <span className="mt-1 line-clamp-1 block text-sm text-muted">{f.answer}</span>}
                  </span>
                  <ChevronDown className={cn("mt-0.5 h-5 w-5 flex-shrink-0 text-muted transition-transform", isOpen && "rotate-180")} aria-hidden />
                </button>
                {isOpen && (
                  <div className="border-t border-line px-5 py-4">
                    <p className="whitespace-pre-wrap text-sm text-ink">{f.answer}</p>
                    {f.category && <span className="mt-3 inline-block rounded-full bg-page px-2.5 py-1 text-xs font-semibold text-muted">{f.category}</span>}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
