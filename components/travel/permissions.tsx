"use client"

import { useMemo, useState } from "react"
import { Check, Minus } from "lucide-react"
import { mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { saveTravelAccessAction } from "@/server/actions/travel"
import { APPROVAL_RULES, TRAVEL_ROLES, TRAVEL_ROLE_LABEL, type TravelAccessRow, type TravelRole } from "@/lib/travel"

type State = Record<string, Record<TravelRole, boolean>>

const toState = (rows: TravelAccessRow[]): State =>
  Object.fromEntries(rows.map((row) => [row.action, Object.fromEntries(TRAVEL_ROLES.map((r) => [r, row.cells[r].on])) as Record<TravelRole, boolean>]))

/** The role × action grid. HR edits who may do what; Finance and HR admins can save. */
export function TravelPermissions({ rows, canEdit }: { rows: TravelAccessRow[]; canEdit: boolean }) {
  const initial = useMemo(() => toState(rows), [rows])
  const [state, setState] = useState<State>(initial)
  const { pending, message, run } = useRun()

  const dirty = JSON.stringify(state) !== JSON.stringify(initial)
  const toggle = (action: string, role: TravelRole) =>
    canEdit && setState((old) => ({ ...old, [action]: { ...old[action], [role]: !old[action][role] } }))

  function save() {
    run(() => saveTravelAccessAction(window.location.pathname.split("/")[1], state))
  }

  return (
    <div className="space-y-6">
      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full min-w-[46rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="px-4 py-3 text-left font-semibold text-ink">What a person can do</th>
              {TRAVEL_ROLES.map((r) => (
                <th key={r} scope="col" className="px-3 py-3 text-center font-semibold text-ink">
                  {TRAVEL_ROLE_LABEL[r].label}
                  <span className="block text-[11px] font-normal text-muted">{TRAVEL_ROLE_LABEL[r].note}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.action} className="border-b border-line last:border-0">
                <th scope="row" className="px-4 py-3 text-left align-top font-medium text-ink">
                  {row.action}
                  <span className="block text-[12px] font-normal text-muted">{row.note}</span>
                </th>
                {TRAVEL_ROLES.map((r) => {
                  const on = state[row.action][r]
                  const note = row.cells[r].note
                  return (
                    <td key={r} className="px-3 py-3 text-center align-top">
                      <button
                        type="button"
                        onClick={() => toggle(row.action, r)}
                        disabled={!canEdit}
                        aria-pressed={on}
                        aria-label={`${row.action} — ${TRAVEL_ROLE_LABEL[r].label}: ${on ? "allowed" : "not allowed"}`}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full ${on ? "bg-brand text-white" : "bg-page text-gray-400"} ${canEdit ? "hover:opacity-80" : "cursor-default"}`}
                      >
                        {on ? <Check className="h-4 w-4" aria-hidden /> : <Minus className="h-4 w-4" aria-hidden />}
                      </button>
                      {on && note && <span className="mt-1 block text-[11px] text-muted">{note}</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={save} disabled={pending || !dirty} className={mainBtn}>
            {pending ? "Saving…" : "Save changes"}
          </button>
          {dirty && !pending && (
            <button type="button" onClick={() => setState(initial)} className={plainBtn}>Reset</button>
          )}
          <RunMessage message={message} />
        </div>
      )}

      <section aria-labelledby="approval-rules">
        <h2 id="approval-rules" className="text-sm font-semibold text-ink">Approval rules</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {APPROVAL_RULES.map((rule) => (
            <div key={rule.title} className="rounded-2xl border border-line bg-white p-4">
              <p className="text-sm font-semibold text-ink">{rule.title}</p>
              <p className="mt-1 text-[13px] text-muted">{rule.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
