"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Ban, CalendarClock, CalendarDays, CalendarRange, Repeat, Tag, Wallet, WalletCards } from "lucide-react"
import type { LeaveTypeInput } from "@/lib/leave-type-schema"
import { ACCRUAL_TEXT, ACCRUALS, perPart, type Accrual } from "@/lib/leave-accrual"
import { fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RequiredMark } from "@/components/ui/required-mark"
import { cn } from "@/lib/utils"
import { createLeaveType, updateLeaveType, type LeaveTypeResult } from "@/server/actions/leave-types"
import type { LeaveTypeRow } from "./leave-policy"
import { OptionCard, SettingHead, Stepper, Switch } from "./parts"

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

const toForm = (t: LeaveTypeRow): Form => ({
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
})

const toInput = (f: Form): LeaveTypeInput => ({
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
})

export const SWATCHES = ["#3A5A8C", "#0D9488", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#0EA5E9", "#64748B"]
export const DEFAULT_COLOR = "#3A5A8C"
const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c)

type Pay = "paid" | "lop" | "unpaid"
const PAY: { value: Pay; icon: typeof Wallet; title: string; text: string }[] = [
  { value: "paid", icon: Wallet, title: "Paid", text: "Salary is not cut. Requests beyond the balance are refused." },
  { value: "lop", icon: WalletCards, title: "Paid, then loss of pay", text: "Days beyond the balance are allowed and cut from salary, instead of refused." },
  { value: "unpaid", icon: Ban, title: "Unpaid", text: "Loss of pay: no limit, and every day is cut from salary." },
]
const ACCRUAL_ICON: Record<Accrual, typeof Wallet> = { YEARLY: CalendarDays, HALF_YEARLY: CalendarRange, MONTHLY: CalendarClock }

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`

/** Adding or changing a leave type, as its own page, with a preview of how it reads. */
export function LeaveTypeEditor({ orgSlug, year, original, takenCodes }: { orgSlug: string; year: number; original?: LeaveTypeRow; takenCodes: string[] }) {
  const router = useRouter()
  const back = `/${orgSlug}/settings/leave`
  const [f, setF] = useState<Form>(original ? toForm(original) : EMPTY)
  const [apply, setApply] = useState(false)
  const [result, setResult] = useState<LeaveTypeResult | null>(null)
  const [pending, start] = useTransition()
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }))

  const n = Number(f.daysAllowed)
  const daysOk = f.daysAllowed.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 365
  // Types given in parts follow a new allowance by themselves, so only yearly ones ask
  const allowanceChanged = !!original && f.accrual === "YEARLY" && daysOk && n !== original.daysAllowed
  const per = daysOk ? perPart({ accrual: f.accrual, daysAllowed: n }) : 0
  const codeTaken = f.code.trim() !== "" && takenCodes.some((c) => c.toUpperCase() === f.code.trim().toUpperCase())
  const pay: Pay = !f.isPaid ? "unpaid" : f.lopWhenShort ? "lop" : "paid"
  const color = isHex(f.color) ? f.color : DEFAULT_COLOR

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setResult(null)
    start(async () => {
      const r = original ? await updateLeaveType(orgSlug, original.id, toInput(f), allowanceChanged && apply) : await createLeaveType(orgSlug, toInput(f))
      // Names left unchanged need reading, so those stay on this page; otherwise back to the list
      if (r.ok && !(r.skipped && r.skipped.length)) {
        router.push(`${back}?done=${original ? "saved" : "added"}&code=${encodeURIComponent(f.code.trim().toUpperCase())}`)
        return
      }
      setResult(r)
    })
  }

  // What the preview says, in the words people read
  const given = f.accrual === "YEARLY"
    ? `${days(daysOk ? n : 0)} on 1 January`
    : f.accrual === "MONTHLY"
      ? `${days(per)} on the 1st of each month`
      : `${days(per)} on 1 January and ${days(per)} on 1 July${f.lapseEachPeriod ? "; unused days end on 30 June" : ""}`
  const carry = !f.carryForward ? "Unused days do not carry into next year" : f.maxCarry.trim() === "" ? "Unused days carry into next year, no limit" : `Up to ${days(Number(f.maxCarry) || 0)} carry into next year`

  return (
    <div className="space-y-5">
      <Link href={back} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> Leave policy</Link>
      <div>
        <h1 className="text-xl font-bold text-ink">{original ? `Edit ${original.name}` : "Add leave type"}</h1>
        <p className="mt-1 text-sm text-muted">{original ? "Changes apply to new requests at once." : "A new kind of leave people can request."} Fields marked <span className="text-red-600">*</span> are required.</p>
      </div>

      {result && (
        <div role={result.ok ? "status" : "alert"} className={cn("rounded-xl border px-4 py-3 text-sm", result.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700")}>
          <p>{result.message}</p>
          {result.ok && result.skipped && result.skipped.length > 0 && (
            <div className="mt-2">
              <p className="font-medium">Left unchanged, adjust by hand on their profile if needed:</p>
              <ul className="mt-1 list-disc pl-5">{result.skipped.map((s, i) => <li key={i}>{s}</li>)}</ul>
              <Link href={back} className="mt-3 inline-block font-semibold underline">Back to leave policy</Link>
            </div>
          )}
        </div>
      )}

      <form onSubmit={submit} className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_19rem] xl:items-start">
        <div className="min-w-0 space-y-5">
          <section className="rounded-2xl border border-line bg-white p-5">
            <SettingHead icon={Tag} title="Name and look" text="How the leave type shows in requests, calendars and balances." />
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
              <label className="text-xs font-medium text-muted">
                Name<RequiredMark />
                <input required maxLength={60} value={f.name} onChange={(e) => set("name", e.target.value)} className={fieldCls} placeholder="Annual Leave" />
              </label>
              <label className="text-xs font-medium text-muted">
                Code<RequiredMark />
                <input required maxLength={10} value={f.code} onChange={(e) => set("code", e.target.value.toUpperCase())} aria-invalid={codeTaken} className={cn(fieldCls, codeTaken && "border-red-400")} placeholder="AL" />
                <span className={cn("mt-1 block text-[11px]", codeTaken ? "text-red-600" : "text-muted")}>{codeTaken ? "Another leave type uses this code" : "Short and unique"}</span>
              </label>
              <label className="text-xs font-medium text-muted sm:col-span-2">
                Description
                <input maxLength={200} value={f.description} onChange={(e) => set("description", e.target.value)} className={fieldCls} placeholder="When people use this leave" />
              </label>
              <div className="text-xs font-medium text-muted sm:col-span-2">
                Colour
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {SWATCHES.map((c) => {
                    const on = f.color.toLowerCase() === c.toLowerCase()
                    return <button key={c} type="button" onClick={() => set("color", on ? "" : c)} aria-label={`Colour ${c}`} aria-pressed={on} className={cn("h-8 w-8 rounded-full ring-offset-2 transition-shadow", on ? "ring-2 ring-brand" : "ring-1 ring-line hover:ring-gray-300")} style={{ backgroundColor: c }} />
                  })}
                  <input value={f.color} onChange={(e) => set("color", e.target.value)} aria-label="Custom colour" placeholder="#3A5A8C" className="h-8 w-24 rounded-full border border-gray-300 px-3 text-xs text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-white p-5">
            <SettingHead icon={CalendarRange} title="Allowance" text="How many days a year, and when they are given." />
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Stepper id="days-allowed" label="Days per year" value={f.daysAllowed} onChange={(v) => set("daysAllowed", v)} min={0} max={365} decimals />
              <span className="text-sm text-muted">days a year<RequiredMark /></span>
              {!daysOk && <span className="text-xs text-red-600">From 0 to 365, half days allowed</span>}
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {ACCRUALS.map((a) => (
                <OptionCard key={a} name="accrual" checked={f.accrual === a} onPick={() => set("accrual", a)} icon={ACCRUAL_ICON[a]} title={ACCRUAL_TEXT[a].label} text={`Given ${ACCRUAL_TEXT[a].per}.`} />
              ))}
            </div>
            {f.accrual !== "YEARLY" && daysOk && (
              <p className="mt-3 rounded-xl bg-page px-4 py-3 text-xs text-muted">
                {f.accrual === "MONTHLY"
                  ? `${days(per)} on the 1st of each month, adding up through the year. Someone who joins mid-month gets that month in full.`
                  : `${days(per)} on 1 January and ${per} on 1 July. Someone who joins mid-way gets that half in full.`}
              </p>
            )}
            {f.accrual === "HALF_YEARLY" && (
              <div className="mt-3 flex items-start justify-between gap-4 rounded-xl border border-line px-4 py-3">
                <span>
                  <span className="block text-sm font-semibold text-ink">Unused days end on 30 June</span>
                  <span className="block text-xs text-muted">What is left of the January half does not move into the July half. One request cannot cover both 30 June and 1 July.</span>
                </span>
                <Switch id="lapse" checked={f.lapseEachPeriod} onChange={(v) => set("lapseEachPeriod", v)} label="Unused days end on 30 June" />
              </div>
            )}
            {allowanceChanged && original && (
              <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand" />
                <span>
                  <span className="block font-semibold">Days a year change from {original.daysAllowed} to {f.daysAllowed}. Also apply to existing balances?</span>
                  <span className="mt-0.5 block text-xs">
                    The {original.balancesThisYear} balance{original.balancesThisYear === 1 ? "" : "s"} that already exist for {year} (and any booked ahead). Without this, only
                    balances created from now on get the new figure. Nobody&apos;s balance is taken below what they have already used or requested.
                  </span>
                </span>
              </label>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-white p-5">
            <SettingHead icon={Wallet} title="Pay" text="Whether salary is cut for these days." />
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {PAY.map((p) => (
                <OptionCard key={p.value} name="pay" checked={pay === p.value} onPick={() => setF((s) => ({ ...s, isPaid: p.value !== "unpaid", lopWhenShort: p.value === "lop" }))} icon={p.icon} title={p.title} text={p.text} />
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-white p-5">
            <SettingHead icon={Repeat} title="Carry forward" text="Whether unused days move into next year.">
              <Switch id="carry" checked={f.carryForward} onChange={(v) => set("carryForward", v)} label="Carry forward unused days" />
            </SettingHead>
            {f.carryForward && (
              <label className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-line px-4 py-3 text-sm text-ink">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Most days that can carry</span>
                  <span className="block text-xs text-muted">Leave empty for no limit.</span>
                </span>
                <input type="number" min={0} max={365} step={0.5} value={f.maxCarry} onChange={(e) => set("maxCarry", e.target.value)} placeholder="No limit" className="h-10 w-28 rounded-full border border-gray-300 px-4 text-center text-sm font-semibold tabular-nums text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
              </label>
            )}
          </section>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={pending || !daysOk || codeTaken} className={mainBtn}>{pending ? "Saving…" : original ? "Save changes" : "Add leave type"}</button>
            <Link href={back} className={plainBtn}>Cancel</Link>
          </div>
        </div>

        {/* How it reads, as it is filled in */}
        <aside aria-label="Preview" className="order-first overflow-hidden rounded-2xl border border-line bg-white xl:order-none">
          <p className="border-b border-line bg-page/60 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted">Preview</p>
          <div className="p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[11px] font-bold tracking-wide" style={{ backgroundColor: `${color}1f`, color }}>{(f.code || "—").slice(0, 4)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-ink">{f.name || "Leave type name"}</p>
                <p className="line-clamp-2 text-xs text-muted">{f.description || "No description"}</p>
              </div>
            </div>
            <p className="mt-4 flex items-baseline gap-1.5">
              <span className="text-4xl font-semibold leading-none tabular-nums text-ink">{daysOk ? n : "–"}</span>
              <span className="text-sm text-muted">days a year</span>
            </p>
            <ul className="mt-4 space-y-2.5 text-xs text-ink">
              <li className="flex gap-2.5"><CalendarRange className="mt-px h-4 w-4 shrink-0 text-muted" aria-hidden /><span>{given}</span></li>
              <li className="flex gap-2.5"><Wallet className="mt-px h-4 w-4 shrink-0 text-muted" aria-hidden /><span>{PAY.find((p) => p.value === pay)!.title}</span></li>
              <li className="flex gap-2.5"><Repeat className="mt-px h-4 w-4 shrink-0 text-muted" aria-hidden /><span>{carry}</span></li>
            </ul>
          </div>
        </aside>
      </form>
    </div>
  )
}
