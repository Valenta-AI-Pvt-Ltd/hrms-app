"use client"

import { useState } from "react"
import { Check, Lock, Mail, Minus, ShieldCheck, UserRoundCheck } from "lucide-react"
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
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:flex-row sm:items-center">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>{canEdit ? <ShieldCheck className="h-5 w-5" /> : <Lock className="h-5 w-5" />}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">Who can do what in Onboarding</p>
          <p className="text-[13px] text-muted">{canEdit ? "Tick or untick a cell, then save your changes." : "View only. Only the super admin can change this table."}</p>
        </div>
        {canEdit && <button type="button" disabled={pending || !dirty} onClick={save} className={mainBtn}><Check aria-hidden />{pending ? "Saving…" : dirty ? "Save changes" : "Saved"}</button>}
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
                      {canEdit ? (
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
                const cls = cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", on ? "bg-emerald-50 text-emerald-800" : "bg-page text-muted")
                const body = <>{on ? <Check className="h-3 w-3" strokeWidth={3} aria-hidden /> : <Minus className="h-3 w-3" aria-hidden />}{rc.label}{cell?.note && on && <span className="font-normal">· {cell.note}</span>}</>
                return canEdit
                  ? <button key={rc.key} type="button" aria-pressed={on} onClick={() => toggle(ri, rc.key)} className={cls}>{body}</button>
                  : <span key={rc.key} className={cls}>{body}</span>
              })}
            </div>
          </li>
        ))}
      </ul>

      <div className="grid gap-4 sm:grid-cols-2">
        <Info icon={Mail} title="Emails and sign-in">The candidate uses a private link plus a one-time code sent to the same personal email. The link is valid for 7 days; the code for 15 minutes.</Info>
        <Info icon={UserRoundCheck} title="After converting">On conversion the person gets an employee profile and a temporary password to their personal email. IT adds the official email and laptop separately.</Info>
      </div>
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

function Info({ icon: Icon, title, children }: { icon: React.ComponentType<{ className?: string }>; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-line bg-white p-4">
      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Icon className="h-5 w-5" /></span>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{children}</p>
      </div>
    </div>
  )
}
