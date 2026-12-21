"use client"

import { useState } from "react"
import Link from "next/link"
import { LogOut, Trash2 } from "lucide-react"
import { Person, Tag } from "@/components/it-assets/parts"
import { Pager } from "@/components/hr-desk/desk-bar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { CLEARANCE_STATE, reasonText, REJOIN, type ClearanceState } from "@/lib/general"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import { removeExitInterview } from "@/server/actions/allocations-exits"
import type { ExitPerson, ExitRow } from "@/server/exit-interviews"
import { ExitForm } from "./exit-form"

const TONE: Record<ClearanceState, "grey" | "amber" | "green"> = { none: "grey", open: "amber", cleared: "green" }
const HEADS = ["Employee", "Separation date", "Reason for leaving", "Would rejoin", "Liked most", "Anything to share", "Clearance", "Added by / time", "Modified by / time"]

type Props = { orgSlug: string; rows: ExitRow[]; total: number; page: number; pages: number; size: number; choices: ExitPerson[]; isHr: boolean }

export function ExitList({ orgSlug, rows, total, page, pages, size, choices, isHr }: Props) {
  const [editing, setEditing] = useState<ExitRow | null>(null)
  const { pending, message, run } = useRun()
  const anyMay = rows.some((r) => r.may || r.mayRemove)
  const th = "whitespace-nowrap border-b border-line bg-page px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-muted"
  if (total === 0)
    return (
      <div className="rounded-2xl border border-line bg-white px-6 py-14 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-tint text-brand"><LogOut className="h-6 w-6" aria-hidden /></span>
        <p className="mt-3 text-[15px] font-semibold text-ink">No exit interviews in this view</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">When someone leaves, record their exit interview here. Submitting it starts their clearance automatically.</p>
      </div>
    )
  return (
    <div className="rounded-2xl border border-line bg-white">
      <RunMessage message={message} />
      <div role="region" aria-label="Exit interviews" tabIndex={0} className="overflow-x-auto rounded-t-2xl">
        <table className="w-full min-w-[1500px] border-separate border-spacing-0 text-left text-sm text-ink">
          <thead>
            <tr>
              {HEADS.map((h) => <th key={h} scope="col" className={th}>{h}</th>)}
              {anyMay && <th scope="col" className={th}><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="[&_tr:not(:last-child)>td]:border-b [&_td]:border-line">
            {rows.map((r) => (
              <tr key={r.id} className={cn("align-top", r.draft && "bg-page/60")}>
                <td className="px-4 py-3"><Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} />{r.draft && <span className="mt-1 inline-block"><Tag tone="grey">Draft</Tag></span>}</td>
                <td className="whitespace-nowrap px-4 py-3">{r.separationText}</td>
                <td className="px-4 py-3">{reasonText(r.reason, r.reasonOther)}</td>
                <td className="px-4 py-3">{r.rejoin ? REJOIN[r.rejoin] : "—"}</td>
                <td className="max-w-60 px-4 py-3"><p className="line-clamp-3 break-words" title={r.liked}>{r.liked || "—"}</p></td>
                <td className="max-w-60 px-4 py-3"><p className="line-clamp-3 break-words" title={r.shared}>{r.shared || "—"}</p></td>
                <td className="whitespace-nowrap px-4 py-3">
                  {r.clearanceId && r.clearance !== "none" ? (
                    <Link href={`/${orgSlug}/hr-desk/clearance?open=${r.clearanceId}`} className="hover:underline"><Tag tone={TONE[r.clearance]}>{CLEARANCE_STATE[r.clearance]}</Tag></Link>
                  ) : (
                    <Tag tone={TONE[r.clearance]}>{CLEARANCE_STATE[r.clearance]}</Tag>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-[13px]">{r.by.name}<span className="block text-xs text-muted">{r.added}</span></td>
                <td className="whitespace-nowrap px-4 py-3 text-[13px]">{r.changedBy ? <>{r.changedBy.name}<span className="block text-xs text-muted">{r.changed}</span></> : "—"}</td>
                {anyMay && (
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <span className="inline-flex items-center gap-1">
                      {r.may && <button type="button" onClick={() => setEditing(r)} aria-label={`Open the exit interview of ${r.person.name}`} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold hover:bg-page">{r.draft ? "Continue" : "Edit"}</button>}
                      {r.mayRemove && (
                        <button type="button" disabled={pending} onClick={() => window.confirm(`Remove the exit interview of ${r.person.name}? A clearance that has started stays.`) && run(() => removeExitInterview(orgSlug, r.id))} aria-label={`Remove the exit interview of ${r.person.name}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700">
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      )}
                    </span>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} pages={pages} size={size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="exit interview" many="exit interviews" hint="Submitting one starts the clearance" />
      {editing && <ExitForm orgSlug={orgSlug} choices={choices} isHr={isHr} editing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

/** What happens after an exit interview is submitted, so nobody makes the clearance form by hand. */
export function ExitSteps() {
  const steps = [
    ["Exit interview submitted", "Employee or HR submits this form with the separation date."],
    ["Clearance form created", "HR › Clearance gets a new form: relieving date = separation date, manager filled in."],
    ["Teams sign off", "Manager handover, IT assets, Admin, Finance dues, HR exit, each with an owner."],
    ["Employee relieved", "When all sign-offs are done, HR issues the relieving and experience letters."],
  ]
  return (
    <section aria-labelledby="exit-steps" className="rounded-2xl border border-line bg-white p-5">
      <h2 id="exit-steps" className="text-lg font-semibold text-ink">What happens after an exit interview is submitted</h2>
      <p className="text-[13px] text-muted">No one has to create the clearance form by hand</p>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(([title, text], i) => (
          <li key={title} className={cn("rounded-xl border p-4", i === 1 ? "border-brand/40 bg-brand-tint/40" : "border-line")}>
            <span className={cn("flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold text-white", i === 1 ? "bg-brand" : "bg-ink")}>{i + 1}</span>
            <p className="mt-3 font-semibold text-ink">{title}</p>
            <p className="mt-1 text-[13px] text-muted">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
