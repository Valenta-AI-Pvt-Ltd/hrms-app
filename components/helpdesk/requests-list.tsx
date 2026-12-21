"use client"

import Link from "next/link"
import { ChevronRight, Inbox, MessageSquare } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { cn } from "@/lib/utils"
import { ago, STATUS } from "./helpdesk-list"

export type MyRequest = {
  id: string
  title: string
  category: string
  status: string
  priority: string
  createdAt: string
  updatedAt: string
  assignee: string | null
  replies: number
}

export function RequestsList({ orgSlug, requests }: { orgSlug: string; requests: MyRequest[] }) {
  const show = useDisplay()
  const base = `/${orgSlug}/helpdesk`

  if (requests.length === 0)
    return (
      <div className="rounded-2xl border border-line bg-white px-6 py-16 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-tint text-brand" aria-hidden><Inbox className="h-6 w-6" /></span>
        <p className="mt-3 text-[15px] font-semibold text-ink">You have not raised any requests</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">
          <Link href={base} className="font-semibold text-brand hover:underline">Raise one</Link> from Ask Us to get it answered.
        </p>
      </div>
    )

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white">
      <ul className="divide-y divide-line">
        {requests.map((t) => {
          const st = STATUS[t.status] ?? STATUS.OPEN
          return (
            <li key={t.id}>
              <Link href={`${base}/${t.id}`} className="group flex items-center gap-4 px-4 py-3.5 hover:bg-page/60 sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-ink group-hover:text-brand">{t.title}</span>
                    <span className="hidden flex-shrink-0 text-xs text-gray-400 sm:inline">#{t.id.slice(-5).toUpperCase()}</span>
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted" suppressHydrationWarning>
                    <span>{t.category}</span>
                    <span aria-hidden>·</span>
                    <span>{ago(show, t.createdAt)}</span>
                    {t.replies > 0 && (
                      <span className="inline-flex items-center gap-1"><span aria-hidden>·</span><MessageSquare className="h-3 w-3" aria-hidden /> {t.replies}</span>
                    )}
                  </span>
                </span>
                <span className={cn("inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", st.cls)}>
                  <span className={cn("h-1.5 w-1.5 rounded-full", st.dot)} aria-hidden /> {st.label}
                </span>
                <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-300" aria-hidden />
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="border-t border-line bg-page/60 px-5 py-2.5 text-xs text-muted">{requests.length} request{requests.length === 1 ? "" : "s"}</p>
    </div>
  )
}
