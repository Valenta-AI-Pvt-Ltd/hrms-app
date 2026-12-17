"use client"

import { useState } from "react"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"

type Asked = { id: string; name: string; what: string } // what: "leave", for screen readers with the dates
const button = "inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold disabled:opacity-60"

/**
 * Approve and Reject for the rows of a table. Rejecting opens a row below that asks for the reason.
 * `answer` gets the reason, or null to approve.
 */
export function useDecide(answer: (id: string, reject: string | null) => Promise<{ ok: boolean; message?: string }>) {
  const { pending, message, run } = useRun()
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const send = (r: Asked, reject: string | null) =>
    run(
      async () => {
        const res = await answer(r.id, reject)
        return res.ok ? { ok: true, message: `${r.name}: ${r.what} ${reject === null ? "approved" : "rejected"}` } : res
      },
      () => setRejecting(null)
    )

  return {
    message: message && (
      <div className="px-5 py-3">
        <RunMessage message={message} />
      </div>
    ),
    buttons: (r: Asked, when: string) => (
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={() => send(r, null)} aria-label={`Approve ${r.what} of ${r.name}, ${when}`} className={cn(button, "bg-brand text-white hover:bg-brand-dark")}>
          Approve
        </button>
        <button
          type="button"
          disabled={pending}
          aria-expanded={rejecting === r.id}
          aria-label={`Reject ${r.what} of ${r.name}, ${when}`}
          onClick={() => {
            setRejecting(rejecting === r.id ? null : r.id)
            setReason("")
          }}
          className={cn(button, "border border-ink text-ink hover:bg-page")}
        >
          Reject
        </button>
      </div>
    ),
    reasonRow: (r: Asked, columns: number) =>
      rejecting === r.id && (
        <tr>
          <td colSpan={columns} className="px-5 pb-4">
            <form
              className="flex flex-col gap-2 rounded-xl bg-page p-3 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault()
                send(r, reason.trim())
              }}
            >
              <label htmlFor={`why-${r.id}`} className="sr-only">
                Why is it rejected?
              </label>
              <input
                id={`why-${r.id}`}
                autoFocus
                required
                minLength={3}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={`Why is it rejected? ${r.name} will see this.`}
                className="h-10 min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink"
              />
              <div className="flex gap-2">
                <button type="submit" disabled={pending || !reason.trim()} className="h-10 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
                  Reject {r.what}
                </button>
                <button type="button" onClick={() => setRejecting(null)} className="h-10 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-page">
                  Cancel
                </button>
              </div>
            </form>
          </td>
        </tr>
      ),
  }
}
