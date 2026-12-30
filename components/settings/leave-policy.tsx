"use client"

import { useTransition, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Archive, CalendarRange, Clock, Pencil, Plus, Repeat, RotateCcw, Wallet } from "lucide-react"
import { mainBtn } from "@/components/it-assets/panel"
import { ACCRUAL_TEXT, accrualSummary, type Accrual } from "@/lib/leave-accrual"
import { cn } from "@/lib/utils"
import { setLeaveTypeActive, type LeaveTypeResult } from "@/server/actions/leave-types"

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

const DEFAULT_COLOR = "#3A5A8C"
const colorOf = (t: LeaveTypeRow) => (t.color && /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : DEFAULT_COLOR)
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`

const payText = (t: LeaveTypeRow) => (!t.isPaid ? "Unpaid, no limit" : t.lopWhenShort ? "Paid, then loss of pay" : "Paid")
const carryText = (t: LeaveTypeRow) => (!t.carryForward ? "Does not carry" : t.maxCarry == null ? "Carries, no limit" : `Carries up to ${days(t.maxCarry)}`)

type Props = { orgSlug: string; year: number; types: LeaveTypeRow[]; saved?: string | null }

export function LeavePolicy({ orgSlug, year, types, saved }: Props) {
  const router = useRouter()
  const base = `/${orgSlug}/settings/leave`
  const [result, setResult] = useState<LeaveTypeResult | null>(saved ? { ok: true, message: saved } : null)
  const [pending, start] = useTransition()

  function toggleActive(t: LeaveTypeRow) {
    const msg = t.isActive
      ? `Archive ${t.name}? People can no longer request it. Pending requests can still be approved, and balances stay visible.`
      : `Restore ${t.name}? People can request it again.`
    if (!confirm(msg)) return
    start(async () => {
      const r = await setLeaveTypeActive(orgSlug, t.id, !t.isActive)
      setResult(r)
      if (r.ok) router.refresh()
    })
  }

  const active = types.filter((t) => t.isActive)
  const archived = types.filter((t) => !t.isActive)
  const paidDays = active.filter((t) => t.isPaid).reduce((a, t) => a + t.daysAllowed, 0)
  const figures = [
    { label: "Active leave types", value: String(active.length) },
    { label: "Paid days a year", value: String(paidDays) },
    { label: "Carry forward", value: String(active.filter((t) => t.carryForward).length), sub: active.filter((t) => t.carryForward).length === 1 ? "type" : "types" },
    { label: "Pending requests", value: String(types.reduce((a, t) => a + t.pendingRequests, 0)) },
  ]
  const paid = active.filter((t) => t.isPaid && t.daysAllowed > 0)

  return (
    <div className="space-y-5">
      {result && (
        <div role={result.ok ? "status" : "alert"} className={cn("rounded-xl border px-4 py-3 text-sm", result.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700")}>
          {result.message}
        </div>
      )}

      <section aria-label="Leave summary" className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="grid grid-cols-2 gap-px bg-line lg:grid-cols-4">
          {figures.map((f) => (
            <div key={f.label} className="bg-white px-5 py-4">
              <span className="block text-[26px] font-semibold leading-none text-ink tabular-nums">
                {f.value}
                {f.sub && <span className="text-sm font-medium text-muted"> {f.sub}</span>}
              </span>
              <span className="mt-2 block text-sm text-muted">{f.label}</span>
            </div>
          ))}
        </div>
        {/* How the paid days a year are made up */}
        {paidDays > 0 && (
          <div className="border-t border-line px-5 py-4">
            <p className="text-xs font-medium text-muted">Paid days a year, by leave type</p>
            <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-page" role="img" aria-label={paid.map((t) => `${t.name} ${days(t.daysAllowed)}`).join(", ")}>
              {paid.map((t) => <span key={t.id} className="h-full border-r-2 border-white last:border-r-0" style={{ width: `${(t.daysAllowed / paidDays) * 100}%`, backgroundColor: colorOf(t) }} />)}
            </div>
            <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              {paid.map((t) => (
                <li key={t.id} className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: colorOf(t) }} />{t.name} <span className="font-semibold tabular-nums text-ink">{t.daysAllowed}</span></li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-ink">Leave types <span className="ml-1 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-muted ring-1 ring-line">{active.length}</span></h3>
        <Link href={`${base}/new`} className={mainBtn}><Plus aria-hidden /> Add leave type</Link>
      </div>

      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {active.map((t) => {
          const color = colorOf(t)
          return (
            <li key={t.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white transition-shadow hover:shadow-sm">
              <div className="flex items-start gap-3 p-5 pb-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[11px] font-bold tracking-wide" style={{ backgroundColor: `${color}1f`, color }} aria-hidden>{t.code.slice(0, 4)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-ink">{t.name}</p>
                  <p className={cn("line-clamp-2 text-xs", t.description ? "text-muted" : "text-gray-400")}>{t.description || "No description"}</p>
                </div>
                <div className="shrink-0 text-right">
                  <span className="block text-[28px] font-semibold leading-none text-ink tabular-nums">{t.daysAllowed}</span>
                  <span className="text-[11px] text-muted">days a year</span>
                </div>
              </div>
              <dl className="mx-5 mb-4 divide-y divide-line rounded-xl border border-line text-xs">
                <Fact icon={CalendarRange} term="Given" value={t.accrual === "YEARLY" ? `${ACCRUAL_TEXT.YEARLY.label}, ${ACCRUAL_TEXT.YEARLY.per}` : accrualSummary(t)} />
                <Fact icon={Wallet} term="Pay" value={payText(t)} tone={!t.isPaid ? "muted" : t.lopWhenShort ? "amber" : "green"} />
                <Fact icon={Repeat} term="Carry" value={carryText(t)} tone={t.carryForward ? "brand" : "muted"} />
              </dl>
              <div className="mt-auto flex items-center gap-2 border-t border-line bg-page/40 px-5 py-2.5">
                <span className="min-w-0 flex-1 truncate text-xs text-muted">
                  {t.balancesThisYear} balance{t.balancesThisYear === 1 ? "" : "s"} in {year}
                  {t.pendingRequests > 0 && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800"><Clock className="h-3 w-3" aria-hidden />{t.pendingRequests} pending</span>}
                </span>
                <Link href={`${base}/${t.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-brand hover:bg-brand-tint"><Pencil className="h-3.5 w-3.5" aria-hidden /> Edit</Link>
                <button type="button" disabled={pending} onClick={() => toggleActive(t)} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted hover:bg-page hover:text-ink disabled:opacity-50"><Archive className="h-3.5 w-3.5" aria-hidden /> Archive</button>
              </div>
            </li>
          )
        })}
        <li>
          <Link href={`${base}/new`} className="flex h-full min-h-[14rem] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line text-sm font-semibold text-muted transition-colors hover:border-brand/50 hover:bg-brand-tint/30 hover:text-brand">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-white ring-1 ring-line" aria-hidden><Plus className="h-5 w-5" /></span>
            Add a leave type
            <span className="text-xs font-normal">Name, allowance, pay and carry forward</span>
          </Link>
        </li>
      </ul>

      {archived.length > 0 && (
        <section aria-labelledby="archived-heading" className="overflow-hidden rounded-2xl border border-line bg-white">
          <h3 id="archived-heading" className="border-b border-line px-5 py-3.5 text-sm font-semibold text-ink">
            Archived <span className="ml-1 font-normal text-muted">{archived.length}</span>
          </h3>
          <ul className="divide-y divide-line">
            {archived.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-page text-[10px] font-bold text-muted" aria-hidden>{t.code.slice(0, 4)}</span>
                <span className="min-w-0 flex-1 text-muted">
                  <span className="font-medium text-ink">{t.name}</span> <span className="text-xs">· {days(t.daysAllowed)} a year</span>
                  {t.pendingRequests > 0 && <span className="ml-2 text-xs text-amber-700">{t.pendingRequests} pending</span>}
                </span>
                <button type="button" disabled={pending} onClick={() => toggleActive(t)} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-brand hover:bg-brand-tint disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5" aria-hidden /> Restore</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

const TONE = { green: "text-emerald-700", amber: "text-amber-800", brand: "text-brand-dark", muted: "text-muted", ink: "text-ink" }

function Fact({ icon: Icon, term, value, tone = "ink" }: { icon: typeof Wallet; term: string; value: string; tone?: keyof typeof TONE }) {
  return (
    <div className="flex items-center gap-2.5 px-3 py-2">
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
      <dt className="w-11 shrink-0 text-muted">{term}</dt>
      <dd className={cn("min-w-0 flex-1 truncate font-medium", TONE[tone])} title={value}>{value}</dd>
    </div>
  )
}
