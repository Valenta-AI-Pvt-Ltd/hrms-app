"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowRight, BadgeCheck, ClipboardCheck, FileCheck2, Heart, LogOut, MessageSquareText, Pencil, Repeat, Trash2, UserCheck, Users } from "lucide-react"
import { Person, Tag } from "@/components/it-assets/parts"
import { Pager } from "@/components/hr-desk/desk-bar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { CLEARANCE_STATE, reasonText, REJOIN, type ClearanceState, type Rejoin } from "@/lib/general"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import { removeExitInterview } from "@/server/actions/allocations-exits"
import type { ExitPerson, ExitRow } from "@/server/exit-interviews"
import { ExitForm } from "./exit-form"

const TONE: Record<ClearanceState, "grey" | "amber" | "green"> = { none: "grey", open: "amber", cleared: "green" }
const EDGE: Record<ClearanceState, string> = { none: "bg-gray-300", open: "bg-amber-400", cleared: "bg-emerald-500" }
const REJOIN_CLS: Record<Rejoin, string> = { yes: "bg-emerald-50 text-emerald-800", no: "bg-red-50 text-red-800", maybe: "bg-amber-50 text-amber-900" }

type Props = { orgSlug: string; rows: ExitRow[]; total: number; page: number; pages: number; size: number; choices: ExitPerson[]; isHr: boolean }

export function ExitList({ orgSlug, rows, total, page, pages, size, choices, isHr }: Props) {
  const [editing, setEditing] = useState<ExitRow | null>(null)
  const { pending, message, run } = useRun()
  if (total === 0)
    return (
      <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><LogOut className="h-5 w-5" /></span>
        <p className="mt-3 text-[15px] font-semibold text-ink">No exit interviews in this view</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">When someone leaves, record their exit interview here. Submitting it starts their clearance automatically.</p>
      </div>
    )
  return (
    <div className="space-y-3">
      <RunMessage message={message} />
      <ul className="space-y-3">
        {rows.map((r) => {
          const [day, month] = dayMonth(r.separation)
          const clearance = <Tag tone={TONE[r.clearance]}>{CLEARANCE_STATE[r.clearance]}</Tag>
          return (
            <li key={r.id} className={cn("@container flex overflow-hidden rounded-2xl border border-line bg-white transition hover:shadow-sm", r.draft && "bg-page/60")}>
              <span className={cn("w-1.5 flex-shrink-0", EDGE[r.clearance])} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 p-4 sm:p-5 @xl:grid-cols-[auto_minmax(0,1fr)_auto]">
                  <span className="flex h-14 w-14 flex-shrink-0 flex-col items-center justify-center rounded-xl bg-ink text-white" title="Separation date">
                    <span className="text-lg font-bold leading-none tabular-nums">{day}</span>
                    <span className="mt-0.5 text-[11px] uppercase tracking-wide text-brand-light">{month}</span>
                  </span>
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code} · leaves ${r.separationText}`} />
                      {r.draft && <Tag tone="grey">Draft</Tag>}
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-page px-2.5 py-1 font-medium text-ink"><LogOut className="h-3.5 w-3.5 text-muted" aria-hidden />{reasonText(r.reason, r.reasonOther)}</span>
                      <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold", r.rejoin ? REJOIN_CLS[r.rejoin] : "bg-page text-muted")}>
                        <Repeat className="h-3.5 w-3.5" aria-hidden />Would rejoin: {r.rejoin ? REJOIN[r.rejoin] : "Not answered"}
                      </span>
                    </div>
                  </div>
                  <div className="col-span-2 flex items-center justify-end gap-1.5 empty:hidden @xl:col-span-1">
                    {r.may && (
                      <button type="button" onClick={() => setEditing(r)} aria-label={`Open the exit interview of ${r.person.name}`} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-ink hover:border-brand hover:text-brand">
                        <Pencil className="h-3.5 w-3.5" aria-hidden /> {r.draft ? "Continue" : "Edit"}
                      </button>
                    )}
                    {r.mayRemove && (
                      <button type="button" disabled={pending} onClick={() => window.confirm(`Remove the exit interview of ${r.person.name}? A clearance that has started stays.`) && run(() => removeExitInterview(orgSlug, r.id))} aria-label={`Remove the exit interview of ${r.person.name}`} className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700">
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 px-4 pb-4 sm:px-5 @2xl:grid-cols-2">
                  <Answer icon={Heart} label="Liked most" text={r.liked} />
                  <Answer icon={MessageSquareText} label="Anything to share" text={r.shared} />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line bg-page/40 px-4 py-2.5 text-xs text-muted sm:px-5">
                  <span className="flex items-center gap-2">
                    <span className="font-semibold text-ink">Clearance</span>
                    {r.clearanceId && r.clearance !== "none" ? (
                      <Link href={`/${orgSlug}/hr-desk/clearance?open=${r.clearanceId}`} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline">{clearance}<span className="sr-only">Open the clearance</span><ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
                    ) : clearance}
                  </span>
                  <span className="flex flex-wrap gap-x-4 gap-y-1">
                    <span>Added by <b className="font-semibold text-ink">{r.by.name}</b> · {r.added}</span>
                    {r.changedBy && <span>Changed by <b className="font-semibold text-ink">{r.changedBy.name}</b> · {r.changed}</span>}
                  </span>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="rounded-2xl border border-line bg-white [&>div]:border-t-0">
        <Pager page={page} pages={pages} size={size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="exit interview" many="exit interviews" hint="Submitting one starts the clearance" />
      </div>
      {editing && <ExitForm orgSlug={orgSlug} choices={choices} isHr={isHr} editing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function Answer({ icon: Icon, label, text }: { icon: React.ComponentType<{ className?: string }>; label: string; text: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-page/60 px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</p>
      <p className={cn("mt-1 line-clamp-3 break-words text-sm", text ? "text-ink" : "text-muted")} title={text || undefined}>{text || "No answer"}</p>
    </div>
  )
}

const dayMonth = (iso: string) => {
  const d = new Date(iso + "T00:00:00Z")
  return Number.isNaN(d.getTime()) ? ["—", ""] : [String(d.getUTCDate()), d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })]
}

/** What happens after an exit interview is submitted, so nobody makes the clearance form by hand. */
export function ExitSteps() {
  const steps = [
    { title: "Exit interview submitted", text: "Employee or HR submits this form with the separation date.", icon: ClipboardCheck, who: "Employee or HR" },
    { title: "Clearance form created", text: "HR › Clearance gets a new form: relieving date = separation date, manager filled in.", icon: FileCheck2, who: "Automatic" },
    { title: "Teams sign off", text: "Manager handover, IT assets, Admin, Finance dues, HR exit, each with an owner.", icon: Users, who: "5 teams" },
    { title: "Employee relieved", text: "When all sign-offs are done, HR issues the relieving and experience letters.", icon: BadgeCheck, who: "HR" },
  ]
  return (
    <section aria-labelledby="exit-steps" className="rounded-2xl border border-line bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="exit-steps" className="text-lg font-semibold text-ink">What happens after an exit interview is submitted</h2>
          <p className="text-[13px] text-muted">No one has to create the clearance form by hand</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-3 py-1 text-xs font-semibold text-brand"><UserCheck className="h-3.5 w-3.5" aria-hidden /> 4 steps, 1 form</span>
      </div>
      <ol className="relative mt-6 grid gap-5 lg:grid-cols-4 lg:gap-4">
        <span aria-hidden className="absolute bottom-6 left-5 top-6 w-0.5 bg-line lg:inset-x-[12.5%] lg:bottom-auto lg:top-5 lg:h-0.5 lg:w-auto" />
        {steps.map(({ title, text, icon: Icon, who }, i) => (
          <li key={title} className="relative flex gap-4 lg:flex-col lg:items-center lg:gap-3 lg:text-center">
            <span className={cn("relative z-10 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full ring-4 ring-white", i === 1 ? "bg-brand text-white" : "bg-ink text-white")}>
              <Icon className="h-4.5 w-4.5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Step {i + 1}</p>
              <p className="mt-0.5 font-semibold text-ink">{title}</p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">{text}</p>
              <span className={cn("mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", i === 1 ? "bg-brand-tint text-brand" : "bg-page text-ink")}>{who}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
