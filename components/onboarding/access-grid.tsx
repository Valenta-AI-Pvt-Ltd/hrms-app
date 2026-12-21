"use client"

import { useState } from "react"
import { Check, Lock, Mail } from "lucide-react"
import { mainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { saveAccessAction } from "@/server/actions/joiners"
import { cn } from "@/lib/utils"

type Cell = { on: boolean; note?: string }
type Row = { action: string; note: string; cells: Record<string, Cell> }
type RoleCol = { key: string; label: string; note: string }

export function AccessGrid({ orgSlug, rows, roles, canEdit }: { orgSlug: string; rows: Row[]; roles: RoleCol[]; canEdit: boolean }) {
  const { pending, message, run } = useRun()
  const [grid, setGrid] = useState(() => rows.map((r) => ({ ...r, cells: { ...r.cells } })))
  const [dirty, setDirty] = useState(false)

  const toggle = (ri: number, role: string) => {
    if (!canEdit) return
    setGrid((g) => g.map((r, i) => (i === ri ? { ...r, cells: { ...r.cells, [role]: { ...r.cells[role], on: !r.cells[role].on } } } : r)))
    setDirty(true)
  }

  const save = () => {
    const policy: Record<string, Record<string, boolean>> = {}
    for (const r of grid) policy[r.action] = Object.fromEntries(Object.entries(r.cells).map(([role, c]) => [role, c.on]))
    run(() => saveAccessAction(orgSlug, policy), () => setDirty(false))
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <p className="text-sm text-muted">Who can do what in Onboarding. {canEdit ? "Tick or untick a cell, then save." : <span className="inline-flex items-center gap-1"><Lock className="h-3.5 w-3.5" aria-hidden /> Only the super admin can change this table.</span>}</p>
        {canEdit && <button type="button" disabled={pending || !dirty} onClick={save} className={mainBtn}>{pending ? "Saving…" : "Save changes"}</button>}
      </div>

      <RunMessage message={message} />

      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full min-w-[56rem] text-left text-sm">
          <thead className="bg-page/70">
            <tr>
              <th scope="col" className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-muted">Action</th>
              {roles.map((r) => (
                <th key={r.key} scope="col" className="px-3 py-3 text-center text-[11px] font-semibold text-muted"><span className="block uppercase tracking-wide text-ink">{r.label}</span><span className="block font-normal normal-case text-gray-400">{r.note}</span></th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {grid.map((row, ri) => (
              <tr key={row.action}>
                <td className="px-4 py-3"><span className="block font-medium text-ink">{row.action}</span><span className="block text-xs text-muted">{row.note}</span></td>
                {roles.map((rc) => {
                  const cell = row.cells[rc.key]
                  return (
                    <td key={rc.key} className="px-3 py-3 text-center">
                      <button type="button" disabled={!canEdit} onClick={() => toggle(ri, rc.key)} aria-pressed={cell?.on} aria-label={`${row.action} — ${rc.label}`} className={cn("inline-flex h-7 w-7 items-center justify-center rounded-lg border", cell?.on ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-gray-200 bg-white text-gray-300", canEdit && "hover:border-brand")}>
                        {cell?.on && <Check className="h-4 w-4" aria-hidden />}
                      </button>
                      {cell?.note && <span className="mt-0.5 block text-[10px] text-gray-400">{cell.note}</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-white p-5">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink"><Mail className="h-4 w-4 text-brand" aria-hidden /> Emails and sign-in</h2>
          <p className="text-sm text-muted">The candidate uses a private link plus a one-time code sent to the same personal email. The link is valid for 7 days; the code for 15 minutes.</p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-5">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink"><Check className="h-4 w-4 text-brand" aria-hidden /> After converting</h2>
          <p className="text-sm text-muted">On conversion the person gets an employee profile and a temporary password to their personal email. IT adds the official email and laptop separately.</p>
        </div>
      </div>
    </div>
  )
}
