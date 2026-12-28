"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Check, ChevronLeft, ChevronRight, FileText, Laptop, Palmtree, Send, Timer, UserRoundPen, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import type { MyRequest, RequestState } from "@/server/my-requests"
import { STATE } from "./request-state"

const PAGE = 5

/** An icon for what a request is about */
function requestIcon(what: string): LucideIcon {
  const w = what.toLowerCase()
  if (w === "timesheet") return Timer
  if (w === "profile change") return UserRoundPen
  if (w.includes("asset")) return Laptop
  if (w.includes("leave")) return Palmtree
  return FileText
}

type Filter = "all" | "waiting" | "approved" | "rejected"
const inFilter = (f: Filter, s: RequestState) => f === "all" || s === f || (f === "rejected" && s === "sent_back")

function StatePill({ state }: { state: RequestState }) {
  const st = STATE[state]
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", st.cls)}>
      {state === "approved" ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden /> : <span className={cn("h-1.5 w-1.5 rounded-full", st.dot)} aria-hidden />}
      {st.label}
    </span>
  )
}

/** What the person sent for approval, as a table with filters and pages. */
export function MyRequestsTable({ rows }: { rows: MyRequest[] }) {
  const router = useRouter()
  const [filter, setFilter] = useState<Filter>("all")
  const [page, setPage] = useState(0)

  const shown = rows.filter((r) => inFilter(filter, r.state))
  const pages = Math.max(1, Math.ceil(shown.length / PAGE))
  const at = Math.min(page, pages - 1)
  const slice = shown.slice(at * PAGE, at * PAGE + PAGE)
  const count = (f: Filter) => rows.filter((r) => inFilter(f, r.state)).length

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "waiting", label: "Waiting" },
    { id: "approved", label: "Approved" },
    { id: "rejected", label: "Rejected" },
  ]

  return (
    <section aria-labelledby="my-requests" className="rounded-2xl border border-brand-light/40 bg-white motion-safe:animate-rise">
      {/* Header: title and filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-brand-light text-brand" aria-hidden>
            <Send className="h-5 w-5" />
          </span>
          <div>
            <h2 id="my-requests" className="text-[15px] font-semibold text-ink">My requests</h2>
            <p className="text-sm text-muted">{rows.length === 0 ? "Nothing sent yet" : `${rows.length} sent for approval`}</p>
          </div>
        </div>
        {rows.length > 0 && (
          <div role="tablist" aria-label="Show" className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-page p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {filters.map((f) => {
              const on = filter === f.id
              const n = count(f.id)
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => {
                    setFilter(f.id)
                    setPage(0)
                  }}
                  className={cn(
                    "inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition",
                    on ? "bg-white text-ink shadow-[0_1px_3px_rgba(10,39,53,0.12)]" : "text-ink/55 hover:text-ink"
                  )}
                >
                  {f.label}
                  <span className={cn("rounded-full px-1.5 text-[10px] tabular-nums", on ? "bg-brand-tint text-brand" : "bg-white/70 text-ink/50")}>{n}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="mx-5 mb-5 rounded-xl bg-page p-6 text-center text-sm text-muted">You have not sent anything for approval yet.</p>
      ) : (
        <>
          <div className="overflow-x-auto border-y border-line">
            <table className="w-full text-left text-sm md:table-fixed">
              <thead className="bg-page/70 text-[11px] font-semibold uppercase tracking-wider text-muted">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-semibold md:w-[34%]">Request</th>
                  <th scope="col" className="hidden px-3 py-2.5 font-semibold md:table-cell md:w-[30%]">Details</th>
                  <th scope="col" className="hidden px-3 py-2.5 font-semibold sm:table-cell md:w-[16%]">Sent</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold md:w-[14%]">Status</th>
                  <th scope="col" className="hidden w-12 px-3 py-2.5 sm:table-cell"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody key={`${filter}-${at}`} className="divide-y divide-line">
                {slice.map((r, i) => {
                  const Icon = requestIcon(r.what)
                  return (
                    <tr
                      key={r.id}
                      onClick={() => router.push(r.href)}
                      className="group cursor-pointer transition-colors hover:bg-brand-tint/30 motion-safe:animate-rise"
                      style={{ animationDelay: `${i * 40}ms` }}
                    >
                      <td className="py-3 pl-5 pr-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden>
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <Link href={r.href} onClick={(e) => e.stopPropagation()} className="font-semibold text-ink group-hover:text-brand">
                              {r.what}
                            </Link>
                            {/* details sit under the name on small screens */}
                            {r.detail && <p className="text-xs text-muted md:hidden">{r.detail}</p>}
                            <p className="text-xs text-muted sm:hidden">Sent {r.sent}</p>
                            {(r.state === "rejected" || r.state === "sent_back") && r.reason && (
                              <p className="mt-1 max-w-sm break-words rounded-md bg-red-50 px-2 py-1 text-xs text-red-700">Reason: {r.reason}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-3 py-3 text-muted md:table-cell">{r.detail || "—"}</td>
                      <td className="hidden whitespace-nowrap px-3 py-3 text-muted sm:table-cell">{r.sent}</td>
                      <td className="px-3 py-3 pr-5 sm:pr-3"><StatePill state={r.state} /></td>
                      <td className="hidden px-3 py-3 text-right sm:table-cell">
                        <ChevronRight className="ml-auto h-4 w-4 text-ink/30 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
                      </td>
                    </tr>
                  )
                })}
                {slice.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-sm text-muted">No {filter} requests.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pages */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <p className="text-xs text-muted">
              {shown.length === 0 ? "No requests" : <>Showing <span className="font-semibold text-ink tabular-nums">{at * PAGE + 1}–{at * PAGE + slice.length}</span> of <span className="font-semibold text-ink tabular-nums">{shown.length}</span></>}
            </p>
            {pages > 1 && (
              <nav aria-label="Pages" className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={at === 0}
                  onClick={() => setPage(at - 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-ink/70 transition hover:border-brand-light hover:text-brand disabled:pointer-events-none disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
                {Array.from({ length: pages }, (_, p) => (
                  <button
                    key={p}
                    type="button"
                    aria-label={`Page ${p + 1}`}
                    aria-current={p === at ? "page" : undefined}
                    onClick={() => setPage(p)}
                    className={cn(
                      "h-8 min-w-8 rounded-lg px-2 text-xs font-semibold tabular-nums transition",
                      p === at ? "bg-ink text-white" : "text-ink/70 hover:bg-brand-tint/60 hover:text-ink"
                    )}
                  >
                    {p + 1}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={at >= pages - 1}
                  onClick={() => setPage(at + 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-ink/70 transition hover:border-brand-light hover:text-brand disabled:pointer-events-none disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              </nav>
            )}
          </div>
        </>
      )}
    </section>
  )
}
