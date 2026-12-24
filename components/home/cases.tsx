"use client"

import { useState } from "react"
import Link from "next/link"
import { ChevronRight, HelpCircle, LifeBuoy, MessageSquare, Plus } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { ago, CATEGORY_ICON, NewTicket, STATUS, type Ticket } from "@/components/helpdesk/helpdesk-list"
import { cn } from "@/lib/utils"

/** The person's own help desk tickets, newest first. */
export function Cases({ orgSlug, tickets }: { orgSlug: string; tickets: Pick<Ticket, "id" | "title" | "category" | "status" | "createdAt" | "replies">[] }) {
  const show = useDisplay()
  const [adding, setAdding] = useState(false)
  const open = tickets.filter((t) => t.status !== "RESOLVED" && t.status !== "CLOSED").length
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-brand-light text-brand" aria-hidden>
            <LifeBuoy className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-ink">My cases</h2>
            <p className="text-sm text-muted">
              Requests you sent to HR, IT or Finance{tickets.length > 0 && ` · ${open} open`}
            </p>
          </div>
        </div>
        <button type="button" onClick={() => setAdding(true)} className="inline-flex h-10 flex-shrink-0 items-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white shadow-sm shadow-brand/30 hover:bg-brand-dark">
          <Plus className="h-4 w-4" aria-hidden /> New case
        </button>
      </div>
      {tickets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-brand-light/60 bg-white p-10 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden>
            <LifeBuoy className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-medium text-ink">You have no cases yet</p>
          <p className="mt-1 text-sm text-muted">Ask IT, Finance or the office for help and follow the replies here.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-brand-light/40 bg-white">
          {tickets.map((t, i) => {
            const Icon = CATEGORY_ICON[t.category] ?? HelpCircle
            const st = STATUS[t.status]
            return (
              <li key={t.id} className="motion-safe:animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                <Link href={`/${orgSlug}/helpdesk/${t.id}`} className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-brand-tint/40 sm:px-5">
                  <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{t.title}</span>
                    <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted" suppressHydrationWarning>
                      <span>{t.category}</span>
                      <span aria-hidden>·</span>
                      <span suppressHydrationWarning>{ago(show, t.createdAt)}</span>
                      {t.replies > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="h-3 w-3" aria-hidden /> {t.replies} {t.replies === 1 ? "reply" : "replies"}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className={cn("inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", st?.cls)}>
                    <span className={cn("h-1.5 w-1.5 rounded-full", st?.dot)} aria-hidden />
                    {st?.label ?? t.status}
                  </span>
                  <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {adding && <NewTicket orgSlug={orgSlug} onClose={() => setAdding(false)} />}
    </div>
  )
}
