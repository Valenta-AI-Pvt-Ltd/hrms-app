"use client"

import { Fragment, useState } from "react"
import { Avatar } from "@/components/ui/avatar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { approveLeave, rejectLeave } from "@/server/actions/leave"
import type { RequestRow } from "@/server/leave-team"

const EMPTY = {
  waiting: ["Nothing is waiting for you", "When somebody on your team asks for leave, it shows here."],
  approved: ["No approved leave yet", "Leave that was approved shows here."],
  rejected: ["No rejected leave", "Leave that was rejected shows here, with the reason."],
}
const button = "inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold disabled:opacity-60"
const td = "px-4 py-3 align-top first:pl-5 last:pr-5"

/** The table under the filter. Only waiting requests have buttons; the others show the decision. */
export function TeamRequests({ rows, state, orgSlug }: { rows: RequestRow[]; state: keyof typeof EMPTY; orgSlug: string }) {
  const { pending, message, run } = useRun()
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const open = state === "waiting"

  const approve = (r: RequestRow) =>
    run(async () => {
      const res = await approveLeave({ requestId: r.id, orgSlug })
      return res.ok ? { ok: true, message: `${r.person.name}: leave approved` } : res
    })
  const reject = (r: RequestRow) =>
    run(
      async () => {
        const res = await rejectLeave({ requestId: r.id, reason: reason.trim(), orgSlug })
        return res.ok ? { ok: true, message: `${r.person.name}: leave rejected` } : res
      },
      () => setRejecting(null)
    )

  return (
    <>
      {message && (
        <div className="px-5 pb-3">
          <RunMessage message={message} />
        </div>
      )}
      {rows.length === 0 ? (
        <div className="border-t border-line px-6 py-14 text-center">
          <p className="font-semibold text-ink">{EMPTY[state][0]}</p>
          <p className="mt-1 text-sm text-muted">{EMPTY[state][1]}</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-y border-line bg-page text-left text-xs uppercase tracking-wide text-muted">
                {["Employee", "Leave", "When", "Raised on", open ? "Action" : "Decision"].map((h) => (
                  <th key={h} scope="col" className="px-4 py-3 font-semibold first:pl-5 last:pr-5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <tr className="border-t border-line first:border-t-0">
                    <td className={td}>
                      <div className="flex items-center gap-3">
                        <Avatar name={r.person.name} image={r.person.image} className="h-9 w-9 text-xs" />
                        <div className="min-w-0">
                          <p className="font-semibold text-ink">{r.person.name}</p>
                          <p className="text-xs text-muted">#{r.person.code}</p>
                        </div>
                      </div>
                    </td>
                    <td className={cn(td, "max-w-64")}>
                      <p className="text-ink">{r.type}</p>
                      {r.reason && <p className="break-words text-xs text-muted">{r.reason}</p>}
                    </td>
                    <td className={td}>
                      <p className="whitespace-nowrap text-ink">{r.when}</p>
                      <p className="text-xs text-muted">{r.days}</p>
                      {r.note && <p className="text-xs font-semibold text-amber-800">{r.note}</p>}
                    </td>
                    <td className={cn(td, "whitespace-nowrap text-ink")}>{r.raised}</td>
                    <td className={td}>
                      {open ? (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => approve(r)}
                            aria-label={`Approve leave of ${r.person.name}, ${r.when}`}
                            className={cn(button, "bg-brand text-white hover:bg-brand-dark")}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={pending}
                            aria-expanded={rejecting === r.id}
                            aria-label={`Reject leave of ${r.person.name}, ${r.when}`}
                            onClick={() => {
                              setRejecting(rejecting === r.id ? null : r.id)
                              setReason("")
                            }}
                            className={cn(button, "border border-ink text-ink hover:bg-page")}
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <>
                          <p className="text-ink">{r.decided}</p>
                          {r.answer && <p className="max-w-64 break-words text-xs text-muted">Reason: {r.answer}</p>}
                        </>
                      )}
                    </td>
                  </tr>
                  {open && rejecting === r.id && (
                    <tr>
                      <td colSpan={5} className="px-5 pb-4">
                        <form
                          className="flex flex-col gap-2 rounded-xl bg-page p-3 sm:flex-row"
                          onSubmit={(e) => {
                            e.preventDefault()
                            reject(r)
                          }}
                        >
                          <label htmlFor={`why-${r.id}`} className="sr-only">
                            Why is it rejected?
                          </label>
                          <input
                            id={`why-${r.id}`}
                            autoFocus
                            required
                            maxLength={500}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder={`Why is it rejected? ${r.person.name} will see this.`}
                            className="h-10 min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink"
                          />
                          <div className="flex gap-2">
                            <button type="submit" disabled={pending || !reason.trim()} className="h-10 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
                              Reject leave
                            </button>
                            <button type="button" onClick={() => setRejecting(null)} className="h-10 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-page">
                              Cancel
                            </button>
                          </div>
                        </form>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
