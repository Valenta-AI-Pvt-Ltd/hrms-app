"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react"
import { MAX_ROLES, ROLE_DESCRIPTION_MAX, ROLE_TITLE_MAX, type DateFormat } from "@/lib/work-roles"
import { cn } from "@/lib/utils"

/** A role while it is being typed: text as typed (the server trims it), and "still in it" as a box. */
export type RoleDraft = { jobTitle: string; fromDate: string; toDate: string; description: string; current: boolean }

export const blankRole = (): RoleDraft => ({ jobTitle: "", fromDate: "", toDate: "", description: "", current: false })

const s = (v: unknown) => (typeof v === "string" ? v : "")

/** Roles from their stored form (an array, or its JSON text) into what the inputs show. */
export function toDrafts(v: unknown): RoleDraft[] {
  let raw = v
  if (typeof v === "string") {
    try {
      raw = v ? JSON.parse(v) : []
    } catch {
      raw = []
    }
  }
  if (!Array.isArray(raw)) return []
  return raw.map((o) => {
    const r = o && typeof o === "object" ? (o as Record<string, unknown>) : {}
    const fromDate = s(r.fromDate)
    const toDate = s(r.toDate)
    return { jobTitle: s(r.jobTitle), fromDate, toDate, description: s(r.description), current: typeof r.current === "boolean" ? r.current : !!fromDate && !toDate }
  })
}

/** What the server reads: a role still held has no to date. */
export const fromDrafts = (roles: RoleDraft[]) => roles.map((r) => ({ ...r, toDate: r.current ? "" : r.toDate }))

/**
 * The roles at one company, for example Developer and then Manager. The server puts them in date
 * order when saving; the arrows only help while typing.
 */
export function WorkRolesInput({
  roles,
  onChange,
  format,
  inputCls,
  company,
  description = true,
}: {
  roles: RoleDraft[]
  onChange: (roles: RoleDraft[]) => void
  format: DateFormat
  inputCls: string
  company?: string // for screen readers: "Roles at Valenta"
  description?: boolean
}) {
  const set = (i: number, patch: Partial<RoleDraft>) => onChange(roles.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const move = (i: number, by: -1 | 1) => {
    const next = [...roles]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    onChange(next)
  }
  const dateType = format === "day" ? "date" : "month"
  const where = company?.trim() ? ` at ${company.trim()}` : ""

  return (
    <fieldset className="sm:col-span-2">
      <legend className="text-sm text-muted">Roles{where ? <span className="sr-only">{where}</span> : null}</legend>
      <p className="text-xs text-muted">Add each position you held here, for example Developer and then Manager.</p>
      <ol className="mt-2 space-y-3">
        {roles.map((r, i) => (
          <li key={i} className="rounded-xl border border-line bg-page/40 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted">Role {i + 1}</span>
              <span className="flex items-center gap-1">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move role ${i + 1} up`} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white disabled:opacity-30">
                  <ArrowUp className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === roles.length - 1} aria-label={`Move role ${i + 1} down`} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white disabled:opacity-30">
                  <ArrowDown className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" onClick={() => onChange(roles.filter((_, j) => j !== i))} aria-label={`Remove role ${i + 1}${where}`} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-red-700 hover:bg-red-50">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove
                </button>
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm sm:col-span-2">
                <span className="text-muted">Job title<RequiredMark /></span>
                <input className={inputCls} maxLength={ROLE_TITLE_MAX} value={r.jobTitle} onChange={(e) => set(i, { jobTitle: e.target.value })} placeholder="For example: Developer" />
              </label>
              <label className="block text-sm">
                <span className="text-muted">From</span>
                <input type={dateType} className={inputCls} value={r.fromDate} onChange={(e) => set(i, { fromDate: e.target.value })} />
              </label>
              <label className="block text-sm">
                <span className="text-muted">To</span>
                <input type={dateType} className={cn(inputCls, r.current && "opacity-50")} value={r.current ? "" : r.toDate} disabled={r.current} onChange={(e) => set(i, { toDate: e.target.value })} />
              </label>
              <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2">
                <input type="checkbox" checked={r.current} onChange={(e) => set(i, { current: e.target.checked })} className="h-4 w-4 rounded border-gray-300" /> I&apos;m in this role now
              </label>
              {description && (
                <label className="block text-sm sm:col-span-2">
                  <span className="text-muted">Responsibilities</span>
                  <textarea className={inputCls} rows={2} maxLength={ROLE_DESCRIPTION_MAX} value={r.description} onChange={(e) => set(i, { description: e.target.value })} />
                </label>
              )}
            </div>
          </li>
        ))}
      </ol>
      <button
        type="button"
        disabled={roles.length >= MAX_ROLES}
        onClick={() => onChange([...roles, blankRole()])}
        className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-ink hover:bg-page disabled:opacity-50"
      >
        <Plus className="h-4 w-4" aria-hidden /> Add role
      </button>
    </fieldset>
  )
}
