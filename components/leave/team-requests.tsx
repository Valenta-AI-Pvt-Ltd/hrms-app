"use client"

import { Fragment } from "react"
import { Paperclip } from "lucide-react"
import { useDecide } from "@/components/leave/decide"
import { Avatar } from "@/components/ui/avatar"
import type { RequestState } from "@/lib/request-state"
import { cn } from "@/lib/utils"
import { approveLeave, rejectLeave } from "@/server/actions/leave"
import { answerWfh } from "@/server/actions/leave-extra"
import type { RequestRow } from "@/server/leave-team"

const KINDS = {
  leave: { what: "leave", column: "Leave", asks: "asks for leave" },
  wfh: { what: "work from home", column: "Request", asks: "asks to work from home" },
}
const td = "px-4 py-3 align-top first:pl-5 last:pr-5"

/** The table under the filter. Only waiting requests have buttons; the others show the decision. */
export function TeamRequests({ rows, state, kind, orgSlug }: { rows: RequestRow[]; state: RequestState; kind: keyof typeof KINDS; orgSlug: string }) {
  const { what, column, asks } = KINDS[kind]
  const open = state === "waiting"
  const decide = useDecide((id, reject) => {
    if (kind === "wfh") return answerWfh(orgSlug, id, reject)
    return reject === null ? approveLeave({ requestId: id, orgSlug }) : rejectLeave({ requestId: id, reason: reject, orgSlug })
  })
  const empty = {
    waiting: ["Nothing is waiting for you", `When somebody on your team ${asks}, it shows here.`],
    approved: ["Nothing approved yet", "Approved requests show here."],
    rejected: ["Nothing rejected", "Rejected requests show here, with the reason."],
  }[state]

  return (
    <>
      {decide.message}
      {rows.length === 0 ? (
        <div className="border-t border-line px-6 py-14 text-center">
          <p className="font-semibold text-ink">{empty[0]}</p>
          <p className="mt-1 text-sm text-muted">{empty[1]}</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-y border-line bg-page text-left text-xs uppercase tracking-wide text-muted">
                {["Employee", column, "When", "Raised on", open ? "Action" : "Decision"].map((h) => (
                  <th key={h} scope="col" className="px-4 py-3 font-semibold first:pl-5 last:pr-5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const asked = { id: r.id, name: r.person.name, what }
                return (
                  <Fragment key={r.id}>
                    <tr className="border-t border-line first:border-t-0">
                      <td className={td}>
                        <PersonCell person={r.person} />
                      </td>
                      <td className={cn(td, "max-w-64")}>
                        <p className="text-ink">{r.type}</p>
                        {r.reason && <p className="break-words text-xs text-muted">{r.reason}</p>}
                        {r.lines.map((x) => <p key={x} className="break-words text-xs text-muted">{x}</p>)}
                        {r.certificate && ("href" in r.certificate ? (
                          <a href={r.certificate.href} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand underline underline-offset-2 hover:text-brand-dark">
                            <Paperclip className="h-3.5 w-3.5" aria-hidden /> {r.certificate.name}
                          </a>
                        ) : (
                          <p className={cn("mt-1 text-xs font-semibold", r.certificate.required ? "text-amber-800" : "text-muted")}>
                            {r.certificate.required ? "Certificate missing" : "No certificate"}{r.certificate.due && `, can be added until ${r.certificate.due}`}
                          </p>
                        ))}
                      </td>
                      <td className={td}>
                        <p className="whitespace-nowrap text-ink">{r.when}</p>
                        <p className="text-xs text-muted">{r.days}</p>
                        {r.note && <p className="text-xs font-semibold text-amber-800">{r.note}</p>}
                      </td>
                      <td className={cn(td, "whitespace-nowrap text-ink")}>{r.raised}</td>
                      <td className={td}>
                        {open ? (
                          decide.buttons(asked, r.when)
                        ) : (
                          <>
                            <p className="text-ink">{r.decided}</p>
                            {r.answer && <p className="max-w-64 break-words text-xs text-muted">Reason: {r.answer}</p>}
                          </>
                        )}
                      </td>
                    </tr>
                    {open && decide.reasonRow(asked, 5)}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export function PersonCell({ person }: { person: RequestRow["person"] }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar name={person.name} image={person.image} className="h-9 w-9 text-xs" />
      <div className="min-w-0">
        <p className="font-semibold text-ink">{person.name}</p>
        <p className="text-xs text-muted">#{person.code}</p>
      </div>
    </div>
  )
}
