"use client"

import { useState } from "react"
import Link from "next/link"
import { ChevronRight, Plus } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { ago, NewTicket, STATUS, type Ticket } from "@/components/helpdesk/helpdesk-list"
import { cn } from "@/lib/utils"

/** The person's own help desk tickets, newest first. */
export function Cases({ orgSlug, tickets }: { orgSlug: string; tickets: Pick<Ticket, "id" | "title" | "category" | "status" | "createdAt" | "replies">[] }) {
  const show = useDisplay()
  const [adding, setAdding] = useState(false)
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">Requests you sent to HR, IT or Finance.</p>
        <button type="button" onClick={() => setAdding(true)} className="inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark">
          <Plus className="h-4 w-4" aria-hidden /> New case
        </button>
      </div>
      {tickets.length === 0 ? (
        <p className="rounded-xl border border-line bg-white p-8 text-center text-sm text-muted">You have no cases yet.</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
          {tickets.map((t) => (
            <li key={t.id}>
              <Link href={`/${orgSlug}/helpdesk/${t.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-page sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{t.title}</span>
                  <span className="block text-xs text-muted" suppressHydrationWarning>
                    {t.category} · {ago(show, t.createdAt)}{t.replies > 0 && ` · ${t.replies} ${t.replies === 1 ? "reply" : "replies"}`}
                  </span>
                </span>
                <span className={cn("flex-shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold", STATUS[t.status]?.cls)}>{STATUS[t.status]?.label ?? t.status}</span>
                <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-400" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {adding && <NewTicket orgSlug={orgSlug} onClose={() => setAdding(false)} />}
    </div>
  )
}
