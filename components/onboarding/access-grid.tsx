"use client"

import { useState } from "react"
import { Check, Lock, Pencil } from "lucide-react"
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
  const snapshot = () => rows.map((r) => ({ ...r, cells: { ...r.cells } }))
  const [grid, setGrid] = useState(snapshot)
  const [dirty, setDirty] = useState(false)
  const [editing, setEditing] = useState(false)

  const toggle = (ri: number, role: string) => {
    if (!canEdit || !editing) return
    setGrid((g) => g.map((r, i) => (i === ri ? { ...r, cells: { ...r.cells, [role]: { ...r.cells[role], on: !r.cells[role].on } } } : r)))
    setDirty(true)
  }

  const cancel = () => {
    setGrid(snapshot())
    setDirty(false)
    setEditing(false)
  }

  const save = () => {
    const policy: Record<string, Record<string, boolean>> = {}
    for (const r of grid) policy[r.action] = Object.fromEntries(Object.entries(r.cells).map(([role, c]) => [role, c.on]))
    run(() => saveAccessAction(orgSlug, policy), () => { setDirty(false); setEditing(false) })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <p className="text-sm text-muted">Who can do what in Onboarding. {!canEdit ? <span className="inline-flex items-center gap-1"><Lock className="h-3.5 w-3.5" aria-hidden /> Only the super admin or an HR admin can change this table.</span> : editing ? "Tick or untick a cell, then save." : "Click Edit to change who can do what."}</p>
        {canEdit && (editing ? (
          <div className="flex items-center gap-2">
            <button type="button" disabled={pending} onClick={cancel} className="rounded-xl border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-page">Cancel</button>
            <button type="button" disabled={pending || !dirty} onClick={save} className={mainBtn}>{pending ? "Saving…" : "Save changes"}</button>
          </div>
        ) : (
          <button type="button" onClick={() => setEditing(true)} className={cn(mainBtn, "inline-flex items-center gap-1.5")}><Pencil className="h-4 w-4" aria-hidden /> Edit</button>
        ))}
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
                      <button type="button" disabled={!canEdit || !editing} onClick={() => toggle(ri, rc.key)} aria-pressed={cell?.on} aria-label={`${row.action} — ${rc.label}`} className={cn("inline-flex h-7 w-7 items-center justify-center rounded-lg border", cell?.on ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-gray-200 bg-white text-gray-300", editing ? "cursor-pointer hover:border-brand" : "cursor-default")}>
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
    </div>
  )
}
