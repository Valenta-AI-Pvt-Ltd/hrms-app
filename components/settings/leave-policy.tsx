"use client"

import type { LeaveTypeInput } from "@/lib/leave-type-schema"
import { RequiredMark } from "@/components/ui/required-mark"
import { useEffect, useState, useTransition } from "react"
import { createPortal } from "react-dom"
import { Archive, CalendarRange, Clock, Pencil, Plus, Repeat, RotateCcw, Wallet, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { useRouter } from "next/navigation"
import {
  createLeaveType,
  updateLeaveType,
  setLeaveTypeActive,
  type LeaveTypeResult,
} from "@/server/actions/leave-types"
import { ACCRUAL_TEXT, ACCRUALS, accrualSummary, perPart, type Accrual } from "@/lib/leave-accrual"

export type LeaveTypeRow = {
  id: string
  name: string
  code: string
  description: string | null
  daysAllowed: number
  isPaid: boolean
  lopWhenShort: boolean
  carryForward: boolean
  maxCarry: number | null
  accrual: Accrual
  lapseEachPeriod: boolean
  color: string | null
  isActive: boolean
  pendingRequests: number
  balancesThisYear: number
}

type Props = { orgSlug: string; year: number; types: LeaveTypeRow[] }

type Form = {
  name: string
  code: string
  description: string
  daysAllowed: string
  isPaid: boolean
  lopWhenShort: boolean
  carryForward: boolean
  maxCarry: string
  accrual: Accrual
  lapseEachPeriod: boolean
  color: string
}

const EMPTY: Form = {
  name: "", code: "", description: "", daysAllowed: "12", isPaid: true, lopWhenShort: false, carryForward: false, maxCarry: "", accrual: "YEARLY", lapseEachPeriod: false, color: "",
}

function toForm(t: LeaveTypeRow): Form {
  return {
    name: t.name,
    code: t.code,
    description: t.description ?? "",
    daysAllowed: String(t.daysAllowed),
    isPaid: t.isPaid,
    lopWhenShort: t.lopWhenShort,
    carryForward: t.carryForward,
    maxCarry: t.maxCarry == null ? "" : String(t.maxCarry),
    accrual: t.accrual,
    lapseEachPeriod: t.lapseEachPeriod,
    color: t.color ?? "",
  }
}

function toInput(f: Form): LeaveTypeInput {
  return {
    name: f.name,
    code: f.code,
    description: f.description,
    daysAllowed: Number(f.daysAllowed),
    isPaid: f.isPaid,
    lopWhenShort: f.isPaid && f.lopWhenShort,
    carryForward: f.carryForward,
    maxCarry: f.carryForward && f.maxCarry.trim() !== "" ? Number(f.maxCarry) : null,
    accrual: f.accrual,
    lapseEachPeriod: f.accrual === "HALF_YEARLY" && f.lapseEachPeriod,
    color: f.color.trim() || null,
  }
}

const input =
  "mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"

function TypeForm({
  initial,
  original,
  year,
  submitLabel,
  onSubmit,
  onCancel,
  pending,
}: {
  initial: Form
  original?: LeaveTypeRow
  year: number
  submitLabel: string
  onSubmit: (f: Form, applyToExisting: boolean) => void
  onCancel: () => void
  pending: boolean
}) {
  const [f, setF] = useState(initial)
  const [apply, setApply] = useState(false)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }))
  // Types given in parts follow a new allowance by themselves, so only yearly ones ask
  const allowanceChanged = !!original && f.accrual === "YEARLY" && Number(f.daysAllowed) !== original.daysAllowed && f.daysAllowed.trim() !== ""
  const per = Number.isFinite(Number(f.daysAllowed)) ? perPart({ accrual: f.accrual, daysAllowed: Number(f.daysAllowed) }) : 0

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(f, allowanceChanged && apply) }}>
      <div className="grid grid-cols-1 gap-4 px-5 py-5 sm:grid-cols-2 sm:px-6">
        <p className="text-xs text-muted sm:col-span-2">Fields marked <span className="text-red-600">*</span> are required.</p>
        <label className="text-xs font-medium text-muted">
          Name<RequiredMark />
          <input required maxLength={60} value={f.name} onChange={(e) => set("name", e.target.value)} className={input} placeholder="Annual Leave" />
        </label>
        <label className="text-xs font-medium text-muted">
          Code (short, unique)<RequiredMark />
          <input required maxLength={10} value={f.code} onChange={(e) => set("code", e.target.value.toUpperCase())} className={input} placeholder="AL" />
        </label>
        <label className="text-xs font-medium text-muted">
          Days per year<RequiredMark />
          <input required type="number" min={0} max={365} step={0.5} value={f.daysAllowed} onChange={(e) => set("daysAllowed", e.target.value)} className={input} />
        </label>
        <div className="text-xs font-medium text-muted">
          Colour
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => set("color", f.color.toLowerCase() === c.toLowerCase() ? "" : c)}
                aria-label={`Colour ${c}`}
                aria-pressed={f.color.toLowerCase() === c.toLowerCase()}
                className={cn("h-8 w-8 rounded-full ring-offset-2", f.color.toLowerCase() === c.toLowerCase() ? "ring-2 ring-brand" : "ring-1 ring-line")}
                style={{ backgroundColor: c }}
              />
            ))}
            <input value={f.color} onChange={(e) => set("color", e.target.value)} aria-label="Custom colour" placeholder="#3A5A8C" className="h-8 w-24 rounded-lg border border-gray-300 px-2 text-xs text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
          </div>
        </div>
        <label className="text-xs font-medium text-muted sm:col-span-2">
          Description
          <input maxLength={200} value={f.description} onChange={(e) => set("description", e.target.value)} className={input} placeholder="When people use this leave" />
        </label>

        <div className="rounded-lg border border-line p-3.5 sm:col-span-2">
          <p className="text-sm font-semibold text-ink">How the days are given</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {ACCRUALS.map((a) => (
              <label key={a} className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-2.5", f.accrual === a ? "border-brand bg-brand-tint/50" : "border-line")}>
                <input type="radio" name="accrual" checked={f.accrual === a} onChange={() => set("accrual", a)} className="mt-0.5" />
                <span>
                  <span className="block text-sm font-medium text-ink">{ACCRUAL_TEXT[a].label}</span>
                  <span className="block text-xs text-muted">{ACCRUAL_TEXT[a].per}</span>
                </span>
              </label>
            ))}
          </div>
          {f.accrual !== "YEARLY" && (
            <p className="mt-2 text-xs text-muted">
              {f.accrual === "MONTHLY"
                ? `${per} ${per === 1 ? "day" : "days"} on the 1st of each month, adding up through the year. Someone who joins mid-month gets that month in full.`
                : `${per} ${per === 1 ? "day" : "days"} on 1 January and ${per} on 1 July. Someone who joins mid-way gets that half in full.`}
            </p>
          )}
          {f.accrual === "HALF_YEARLY" && (
            <label className="mt-3 flex cursor-pointer items-start gap-3 border-t border-line pt-3">
              <input type="checkbox" checked={f.lapseEachPeriod} onChange={(e) => set("lapseEachPeriod", e.target.checked)} className="mt-0.5" />
              <span>
                <span className="block text-sm font-semibold text-ink">Unused days end on 30 June</span>
                <span className="block text-xs text-muted">What is left of the January half does not move into the July half. One request cannot cover both 30 June and 1 July.</span>
              </span>
            </label>
          )}
        </div>

        <div className={cn("rounded-lg border p-3.5", f.isPaid ? "border-brand bg-brand-tint/50" : "border-line")}>
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={f.isPaid} onChange={(e) => set("isPaid", e.target.checked)} className="mt-0.5" />
            <span>
              <span className="block text-sm font-semibold text-ink">Paid leave</span>
              <span className="block text-xs text-muted">{f.isPaid ? "Salary is not cut for these days." : "Loss of pay: no limit, and every day is cut from salary."}</span>
            </span>
          </label>
          {f.isPaid && (
            <label className="mt-3 flex cursor-pointer items-start gap-3 border-t border-line pt-3">
              <input type="checkbox" checked={f.lopWhenShort} onChange={(e) => set("lopWhenShort", e.target.checked)} className="mt-0.5" />
              <span>
                <span className="block text-sm font-semibold text-ink">Allow loss of pay when it runs out</span>
                <span className="block text-xs text-muted">Days beyond the balance are allowed and cut from salary, instead of refused.</span>
              </span>
            </label>
          )}
        </div>
        <div className={cn("rounded-lg border p-3.5", f.carryForward ? "border-brand bg-brand-tint/50" : "border-line")}>
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={f.carryForward} onChange={(e) => set("carryForward", e.target.checked)} className="mt-0.5" />
            <span>
              <span className="block text-sm font-semibold text-ink">Carry forward</span>
              <span className="block text-xs text-muted">Unused days move into next year.</span>
            </span>
          </label>
          {f.carryForward && (
            <label className="mt-3 block text-xs font-medium text-muted">
              Most days that can carry (empty = no limit)
              <input type="number" min={0} max={365} step={0.5} value={f.maxCarry} onChange={(e) => set("maxCarry", e.target.value)} className={input} />
            </label>
          )}
        </div>

        {allowanceChanged && original && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 sm:col-span-2">
            <p className="font-semibold">Days per year change from {original.daysAllowed} to {f.daysAllowed}.</p>
            <label className="mt-2 flex items-start gap-2">
              <input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} className="mt-0.5" />
              <span>
                Also apply to the {original.balancesThisYear} balance{original.balancesThisYear === 1 ? "" : "s"} that
                already exist for {year} (and any booked ahead). Without this, only balances created from now on get the
                new figure. Nobody&apos;s balance is taken below what they have already used or requested.
              </span>
            </label>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-line bg-page/60 px-5 py-4 sm:px-6">
        <button type="button" onClick={onCancel} className="h-10 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-page">Cancel</button>
        <button type="submit" disabled={pending} className="h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  )
}

const SWATCHES = ["#3A5A8C", "#0D9488", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#0EA5E9", "#64748B"]

/** Dialog around the form; a bottom sheet on phones. */
function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center text-left sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-labelledby="lt-title" className="relative max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:max-w-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden>
              <CalendarRange className="h-5 w-5" />
            </span>
            <h2 id="lt-title" className="text-base font-semibold text-ink">{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-page" aria-label="Close">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  )
}

export function LeavePolicy({ orgSlug, year, types }: Props) {
  const router = useRouter()
  const [editing, setEditing] = useState<string | "new" | null>(null)
  const [result, setResult] = useState<LeaveTypeResult | null>(null)
  const [pending, start] = useTransition()

  function run(fn: () => Promise<LeaveTypeResult>, closeOnOk = true) {
    start(async () => {
      const r = await fn()
      setResult(r)
      if (r.ok) {
        if (closeOnOk) setEditing(null)
        router.refresh()
      }
    })
  }

  function toggleActive(t: LeaveTypeRow) {
    const msg = t.isActive
      ? `Archive ${t.name}? People can no longer request it. Pending requests can still be approved, and balances stay visible.`
      : `Restore ${t.name}? People can request it again.`
    if (confirm(msg)) run(() => setLeaveTypeActive(orgSlug, t.id, !t.isActive), false)
  }

  const active = types.filter((t) => t.isActive)
  const archived = types.filter((t) => !t.isActive)
  const editingType = types.find((t) => t.id === editing)
  const figures = [
    { label: "Active leave types", value: String(active.length) },
    { label: "Paid days a year", value: String(active.filter((t) => t.isPaid).reduce((a, t) => a + t.daysAllowed, 0)) },
    { label: "Carry forward", value: String(active.filter((t) => t.carryForward).length), sub: "types" },
    { label: "Pending requests", value: String(types.reduce((a, t) => a + t.pendingRequests, 0)) },
  ]

  return (
    <div className="space-y-5">
      {result && (
        <div
          role={result.ok ? "status" : "alert"}
          className={cn("rounded-lg border px-4 py-3 text-sm", result.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700")}
        >
          <p>{result.message}</p>
          {result.ok && result.skipped && result.skipped.length > 0 && (
            <div className="mt-2">
              <p className="font-medium">Left unchanged, adjust by hand on their profile if needed:</p>
              <ul className="mt-1 list-disc pl-5">
                {result.skipped.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}

      <section aria-label="Leave summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4">
        {figures.map((f) => (
          <div key={f.label} className="bg-white px-5 py-4">
            <span className="block text-[26px] font-semibold leading-none text-ink tabular-nums">
              {f.value}
              {f.sub && <span className="text-sm font-medium text-muted"> {f.sub}</span>}
            </span>
            <span className="mt-2 block text-sm text-muted">{f.label}</span>
          </div>
        ))}
      </section>

      <div className="flex items-center justify-between">
        <h3 className="text-[15px] font-semibold text-ink">
          Leave types <span className="ml-1 font-normal text-muted">{active.length}</span>
        </h3>
        <button
          type="button"
          onClick={() => { setEditing("new"); setResult(null) }}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          <Plus className="h-4 w-4" aria-hidden /> Add leave type
        </button>
      </div>

      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {active.map((t) => {
          const color = t.color || "#3A5A8C"
          return (
            <li key={t.id} className="relative flex flex-col overflow-hidden rounded-xl border border-line bg-white">
              <div className="flex items-start justify-between gap-3 p-5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
                    <p className="truncate text-[15px] font-semibold text-ink">{t.name}</p>
                    <span className="rounded bg-page px-1.5 py-0.5 text-[11px] font-semibold text-muted">{t.code}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{t.description || "No description"}</p>
                </div>
                <div className="flex-shrink-0 text-right">
                  <span className="block text-[28px] font-semibold leading-none text-ink tabular-nums">{t.daysAllowed}</span>
                  <span className="text-xs text-muted">days / year</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 px-6 pb-4">
                {t.accrual !== "YEARLY" && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-2.5 py-1 text-xs font-medium text-brand-dark">
                    <CalendarRange className="h-3.5 w-3.5" aria-hidden /> {accrualSummary(t)}
                  </span>
                )}
                <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", t.isPaid ? "bg-emerald-50 text-emerald-700" : "bg-page text-muted")}>
                  <Wallet className="h-3.5 w-3.5" aria-hidden /> {t.isPaid ? "Paid" : "Unpaid, no limit"}
                </span>
                {t.isPaid && t.lopWhenShort && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">Loss of pay after the balance</span>
                )}
                <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", t.carryForward ? "bg-brand-tint text-brand-dark" : "bg-page text-muted")}>
                  <Repeat className="h-3.5 w-3.5" aria-hidden />
                  {t.carryForward ? (t.maxCarry == null ? "Carries, no limit" : `Carries up to ${t.maxCarry}`) : "No carry forward"}
                </span>
                {t.pendingRequests > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                    <Clock className="h-3.5 w-3.5" aria-hidden /> {t.pendingRequests} pending
                  </span>
                )}
              </div>
              <div className="mt-auto flex items-center justify-between border-t border-line bg-page/40 px-6 py-2.5">
                <span className="text-xs text-muted">{t.balancesThisYear} balance{t.balancesThisYear === 1 ? "" : "s"} in {year}</span>
                <span className="flex items-center gap-1">
                  <button type="button" onClick={() => { setEditing(t.id); setResult(null) }} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-brand hover:bg-brand-tint">
                    <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                  </button>
                  <button type="button" disabled={pending} onClick={() => toggleActive(t)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-muted hover:bg-page hover:text-ink disabled:opacity-50">
                    <Archive className="h-3.5 w-3.5" aria-hidden /> Archive
                  </button>
                </span>
              </div>
            </li>
          )
        })}
        <li>
          <button
            type="button"
            onClick={() => { setEditing("new"); setResult(null) }}
            className="flex h-full min-h-[11rem] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line text-sm font-semibold text-muted hover:border-brand/50 hover:bg-brand-tint/30 hover:text-brand"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-page" aria-hidden><Plus className="h-5 w-5" /></span>
            Add a leave type
          </button>
        </li>
      </ul>

      {archived.length > 0 && (
        <section aria-labelledby="archived-heading" className="overflow-hidden rounded-xl border border-line bg-white">
          <h3 id="archived-heading" className="border-b border-line px-5 py-3 text-sm font-semibold text-ink">
            Archived <span className="ml-1 font-normal text-muted">{archived.length}</span>
          </h3>
          <ul className="divide-y divide-line">
            {archived.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="min-w-0 text-muted">
                  <span className="font-medium">{t.name}</span> <span className="text-xs">{t.code} · {t.daysAllowed} days</span>
                  {t.pendingRequests > 0 && <span className="ml-2 text-xs text-amber-700">{t.pendingRequests} pending</span>}
                </span>
                <button type="button" disabled={pending} onClick={() => toggleActive(t)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-brand hover:bg-brand-tint disabled:opacity-50">
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Restore
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {editing === "new" && (
        <Dialog title="Add leave type" onClose={() => setEditing(null)}>
          <TypeForm
            initial={EMPTY}
            year={year}
            submitLabel="Add leave type"
            pending={pending}
            onCancel={() => setEditing(null)}
            onSubmit={(f) => run(() => createLeaveType(orgSlug, toInput(f)))}
          />
        </Dialog>
      )}
      {editingType && (
        <Dialog title={`Edit ${editingType.name}`} onClose={() => setEditing(null)}>
          <TypeForm
            initial={toForm(editingType)}
            original={editingType}
            year={year}
            submitLabel="Save changes"
            pending={pending}
            onCancel={() => setEditing(null)}
            onSubmit={(f, apply) => run(() => updateLeaveType(orgSlug, editingType.id, toInput(f), apply))}
          />
        </Dialog>
      )}
    </div>
  )
}
