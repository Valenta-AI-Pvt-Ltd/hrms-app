"use client"

import { useState } from "react"
import { Check, Lock, Minus, Pencil, ShieldCheck } from "lucide-react"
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
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:flex-row sm:items-center">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>{canEdit ? <ShieldCheck className="h-5 w-5" /> : <Lock className="h-5 w-5" />}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">Who can do what in Onboarding</p>
          <p className="text-[13px] text-muted">{!canEdit ? "View only. Only the super admin can change this table." : editing ? "Tick or untick a cell, then save your changes." : "Click Edit to change who can do what."}</p>
        </div>
        {canEdit && (editing ? (
          <div className="flex items-center gap-2">
            <button type="button" disabled={pending} onClick={cancel} className="h-9 rounded-xl border border-line px-4 text-sm font-medium text-ink hover:bg-page">Cancel</button>
            <button type="button" disabled={pending || !dirty} onClick={save} className={mainBtn}><Check aria-hidden />{pending ? "Saving…" : "Save changes"}</button>
          </div>
        ) : (
          <button type="button" onClick={() => setEditing(true)} className={mainBtn}><Pencil aria-hidden />Edit</button>
        ))}
      </div>

      <RunMessage message={message} />

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><Mark on /> Allowed</span>
        <span className="inline-flex items-center gap-1.5"><Mark on={false} /> Not allowed</span>
        <span>A small note under a tick narrows it, for example <b className="font-semibold text-ink">own</b> or <b className="font-semibold text-ink">on behalf</b></span>
      </p>

      {/* Wide boxes: the grid, fitted to the box */}
      <div className="hidden overflow-hidden rounded-2xl border border-line bg-white md:block">
        <table className="w-full table-fixed text-left text-sm">
          <caption className="sr-only">Who can do what in Onboarding</caption>
          <thead className="border-b border-line bg-page/50">
            <tr>
              <th scope="col" className="w-[30%] px-4 py-3 align-bottom text-[11px] font-semibold uppercase tracking-wide text-muted lg:px-5">Action</th>
              {roles.map((r) => (
                <th key={r.key} scope="col" title={`${grid.filter((row) => row.cells[r.key]?.on).length} of ${grid.length} actions`} className="px-1.5 py-3 text-center align-bottom font-normal">
                  <span className="block text-xs font-semibold leading-tight text-ink">{r.label}</span>
                  <span className="mt-0.5 block text-[11px] leading-tight text-muted">{r.note}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {grid.map((row, ri) => (
              <tr key={row.action} className="transition hover:bg-page/40">
                <td className="px-4 py-3 lg:px-5"><span className="block font-semibold text-ink">{row.action}</span><span className="block text-xs text-muted">{row.note}</span></td>
                {roles.map((rc) => {
                  const cell = row.cells[rc.key]
                  return (
                    <td key={rc.key} className="px-1.5 py-3 text-center">
                      {canEdit && editing ? (
                        <button type="button" onClick={() => toggle(ri, rc.key)} aria-pressed={!!cell?.on} aria-label={`${row.action}: ${rc.label}`} className={cn("inline-flex h-7 w-7 items-center justify-center rounded-lg border transition", cell?.on ? "border-emerald-500 bg-emerald-500 text-white" : "border-gray-300 bg-white hover:border-brand")}>
                          {cell?.on && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}
                        </button>
                      ) : (
                        <span role="img" aria-label={`${rc.label}: ${cell?.on ? "allowed" : "not allowed"}`} className="inline-flex"><Mark on={!!cell?.on} /></span>
                      )}
                      {cell?.note && <span className="mt-0.5 block text-[10px] font-medium text-muted">{cell.note}</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Narrow boxes: one card per action, with the roles that may do it */}
      <ul className="space-y-2.5 md:hidden">
        {grid.map((row, ri) => (
          <li key={row.action} className="rounded-2xl border border-line bg-white p-4">
            <p className="font-semibold text-ink">{row.action}</p>
            <p className="text-xs text-muted">{row.note}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {roles.map((rc) => {
                const cell = row.cells[rc.key]
                const on = !!cell?.on
                const cls = cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", on ? "bg-emerald-50 text-emerald-800" : "bg-page text-muted", canEdit && editing && "ring-1 ring-inset ring-gray-300")
                const body = <>{on ? <Check className="h-3 w-3" strokeWidth={3} aria-hidden /> : <Minus className="h-3 w-3" aria-hidden />}{rc.label}{cell?.note && on && <span className="font-normal">· {cell.note}</span>}</>
                return canEdit && editing
                  ? <button key={rc.key} type="button" aria-pressed={on} onClick={() => toggle(ri, rc.key)} className={cls}>{body}</button>
                  : <span key={rc.key} className={cls}>{body}</span>
              })}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Read only: a green tick or a quiet dash, so nothing looks like a box to click. */
function Mark({ on }: { on: boolean }) {
  return on ? (
    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-600" aria-hidden><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
  ) : (
    <span className="flex h-6 w-6 items-center justify-center text-gray-300" aria-hidden><Minus className="h-4 w-4" /></span>
  )
}
