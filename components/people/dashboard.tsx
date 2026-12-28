"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useState, useTransition } from "react"
import {
  Users, Briefcase, CalendarOff, Clock, Check, Cake, PartyPopper, Inbox, ChevronDown, X, SlidersHorizontal, LayoutDashboard, Network, CheckCheck, BarChart3, ChevronRight,
} from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import type { DashboardData } from "@/server/employees-dashboard"
import { approveItem } from "@/server/actions/dashboard"
import { reviewTimesheet } from "@/server/actions/timesheets"

/* ---------- Tabs (used by people/layout.tsx) ---------- */

export function PeopleTabs({ orgSlug, canManage, canApprove }: { orgSlug: string; canManage: boolean; canApprove: boolean }) {
  const pathname = usePathname()
  const base = `/${orgSlug}/people`
  const all = [
    { label: "Dashboard", href: base, show: canManage, icon: LayoutDashboard },
    { label: "Directory", href: `${base}/directory`, show: true, icon: Users },
    { label: "Org chart", href: `${base}/org-chart`, show: true, icon: Network },
    { label: "Approvals", href: `${base}/approvals`, show: canApprove, icon: CheckCheck },
    { label: "Reports", href: `${base}/reports`, show: canManage, icon: BarChart3 },
  ]
  const tabs = all.filter((t) => t.show)

  // Profile pages (/people/<id>) do not show the tab bar
  if (!all.some((t) => t.href === pathname)) return null

  return (
    <nav
      aria-label="People sections"
      className="relative mb-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl border border-line bg-white p-1 [scrollbar-width:none]"
    >
      {tabs.map((t) => {
        const active = pathname === t.href
        const Icon = t.icon
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
              active ? "bg-ink text-white" : "text-muted hover:bg-page hover:text-ink"
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {t.label}
          </Link>
        )
      })}
    </nav>
  )
}

/* ---------- Filters (also used by Directory and Reports) ---------- */

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  children: React.ReactNode
}) {
  return (
    <label className="relative block min-w-0">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full sm:w-auto sm:min-w-[180px] appearance-none rounded-full border border-line bg-white pl-4 pr-9 text-sm text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" aria-hidden />
    </label>
  )
}

export function FilterBar({
  departments,
  locations,
  toolbar = false,
}: {
  departments: string[]
  locations: string[]
  /** true: left-aligned toolbar with a label, a summary and Clear filters (People overview) */
  toolbar?: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()

  function set(key: string, value: string) {
    const p = new URLSearchParams(sp.toString())
    if (value) p.set(key, value)
    else p.delete(key)
    router.push(`${pathname}?${p.toString()}`)
  }

  const dept = sp.get("department") ?? ""
  const loc = sp.get("location") ?? ""

  function clearAll() {
    const p = new URLSearchParams(sp.toString())
    p.delete("department")
    p.delete("location")
    const q = p.toString()
    router.push(q ? `${pathname}?${q}` : pathname)
  }

  const selects = (
    <>
      <Select label="Department" value={dept} onChange={(v) => set("department", v)}>
        <option value="">All departments</option>
        {departments.map((d) => (
          <option key={d} value={d}>{d}</option>
        ))}
      </Select>
      <Select label="Location" value={sp.get("location") ?? ""} onChange={(v) => set("location", v)}>
        <option value="">All locations</option>
        {locations.map((l) => (
          <option key={l} value={l}>{l}</option>
        ))}
      </Select>
    </>
  )

  if (!toolbar) {
    return <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">{selects}</div>
  }

  const active = [dept, loc].filter(Boolean)
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
      <span className="inline-flex items-center gap-2 text-sm font-medium text-ink flex-shrink-0">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden><SlidersHorizontal className="h-4 w-4" /></span> Filter by
      </span>
      <div className="grid grid-cols-2 sm:flex gap-2">{selects}</div>
      <p className={`text-sm text-muted sm:ml-auto ${active.length === 0 ? "hidden sm:block" : ""}`} aria-live="polite">
        {active.length === 0 ? "Showing everyone" : <>Showing <span className="font-medium text-ink">{active.join(", ")}</span></>}
        {active.length > 0 && (
          <button type="button" onClick={clearAll} className="ml-3 font-semibold text-brand hover:text-brand-dark">
            Clear filters
          </button>
        )}
      </p>
    </div>
  )
}

/* ---------- Shared card frame ---------- */

function Panel({
  title,
  icon: Icon,
  aside,
  children,
}: {
  title: string
  icon: React.ComponentType<{ className?: string }>
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
      <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Icon className="h-[18px] w-[18px]" /></span>
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{title}</h2>
        {aside}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
    </section>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{children}</p>
}

/* ---------- Key figures: one strip, split by thin lines (same as Home) ---------- */

type Figure = {
  label: string
  value: number
  sub: string
  icon: React.ComponentType<{ className?: string }>
  attention?: boolean
  /** part of the headcount (0..1): shows a thin bar and a percentage */
  share?: number
  tone: "brand" | "green" | "violet" | "amber"
}

const FIGURE_TONES = {
  brand: { tile: "bg-brand-tint text-brand", bar: "bg-brand" },
  green: { tile: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-500" },
  violet: { tile: "bg-violet-50 text-violet-700", bar: "bg-violet-500" },
  amber: { tile: "bg-amber-50 text-amber-700", bar: "bg-amber-500" },
}

function FigureStrip({ figures }: { figures: Figure[] }) {
  return (
    <section aria-label="Key figures" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {figures.map(({ label, value, sub, icon: Icon, attention, share, tone }) => (
        <div key={label} className={`flex flex-col rounded-2xl border bg-white p-4 sm:p-5 ${attention ? "border-amber-200" : "border-line"}`}>
          <div className="flex items-center gap-2.5">
            <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${FIGURE_TONES[tone].tile}`} aria-hidden>
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="min-w-0 text-sm font-medium leading-tight text-muted">{label}</span>
          </div>
          <span className="mt-3 block text-[28px] font-semibold leading-none tabular-nums text-ink">{value.toLocaleString("en-IN")}</span>
          <span className={`mt-1.5 block truncate text-xs ${attention ? "font-medium text-amber-800" : "text-muted"}`}>{sub}</span>
          {share !== undefined && (
            <span className="mt-auto flex items-center gap-2 pt-3">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-page" aria-hidden>
                <span className={`block h-full rounded-full ${FIGURE_TONES[tone].bar}`} style={{ width: `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%` }} />
              </span>
              <span className="text-xs font-semibold tabular-nums text-ink">{Math.round(share * 100)}%</span>
            </span>
          )}
        </div>
      ))}
    </section>
  )
}

/* ---------- Main dashboard ---------- */

export function DashboardView({
  data,
  orgSlug,
  assistant,
}: {
  data: DashboardData
  orgSlug: string
  /** The HR assistant chat, built on the server (same component as Home). */
  assistant?: React.ReactNode
}) {
  return (
    <div className="space-y-5">
      <FigureStrip
        figures={[
          { label: "Headcount", value: data.headcount, sub: `${data.newThisMonth} new this month`, icon: Users, tone: "brand" },
          { label: "Working today", value: data.workingToday, sub: `${data.workingFromHome} from home`, icon: Briefcase, tone: "green", share: data.headcount ? data.workingToday / data.headcount : 0 },
          { label: "On leave", value: data.onLeave, sub: `${data.onLeaveInMyTeam} in your team`, icon: CalendarOff, tone: "violet", share: data.headcount ? data.onLeave / data.headcount : 0 },
          { label: "Yet to check in", value: data.yetToCheckIn, sub: `As of ${data.asOf}`, icon: Clock, tone: "amber", attention: data.yetToCheckIn > 0, share: data.headcount ? data.yetToCheckIn / data.headcount : 0 },
        ]}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3 xl:items-stretch">
        <div className="xl:col-span-2 space-y-5">
          <ApprovalsInbox items={data.approvals} orgSlug={orgSlug} />
          {assistant}
        </div>
        <div className="space-y-5">
          <HeadcountByDepartment rows={data.headcountByDepartment} />
          <Celebrations {...data.celebrations} />
        </div>
      </div>
    </div>
  )
}

/* ---------- Approvals inbox ---------- */

function ApprovalsInbox({
  items,
  orgSlug,
}: {
  items: DashboardData["approvals"]
  orgSlug: string
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState("")
  const MAX = 6
  const shown = items.slice(0, MAX)
  const [rejectingKey, setRejectingKey] = useState<string | null>(null)
  const [reason, setReason] = useState("")

  function approve(a: DashboardData["approvals"][number]) {
    setError("")
    startTransition(async () => {
      const res = await approveItem(a.kind === "Timesheet" ? { kind: a.kind, id: a.id, seen: a.seen } : { kind: a.kind, id: a.id }, orgSlug)
      if (!res.ok) setError(res.message ?? "Failed")
    })
  }

  function sendBack(a: Extract<DashboardData["approvals"][number], { kind: "Timesheet" }>) {
    setError("")
    startTransition(async () => {
      const res = await reviewTimesheet(orgSlug, a.id, false, reason, a.seen)
      if (!res.ok) {
        setError(res.message ?? "Could not send the timesheet back")
        return
      }
      setRejectingKey(null)
      setReason("")
    })
  }

  return (
    <Panel
      title="Approvals inbox"
      icon={Inbox}
      aside={
        <span className="flex items-center gap-2">
          <span className="whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">{items.length} pending</span>
          {items.length > 0 && <Link href={`/${orgSlug}/people/approvals`} className="hidden items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold text-brand hover:bg-brand-tint sm:inline-flex">Open all <ChevronRight className="h-4 w-4" aria-hidden /></Link>}
        </span>
      }
    >
      {error && (
        <div role="alert" className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {items.length === 0 ? (
        <Empty>Nothing to approve. New requests will show here.</Empty>
      ) : (
        <>
        <ul className="space-y-2">
          {shown.map((a) => {
            const k = a.kind + a.id
            return (
              <li key={k} className="rounded-xl border border-line p-3 transition-colors hover:bg-page/50">
                <div className="flex flex-wrap items-center gap-3">
                  <Avatar name={a.employeeName} image={a.employeeImage} className="h-10 w-10 text-xs font-bold" />
                  <div className="min-w-[10rem] flex-1">
                    <p className="text-sm font-semibold text-ink truncate">{a.employeeName}</p>
                    <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted">
                      <span className={`inline-flex flex-shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${a.kind === "Leave" ? "bg-violet-50 text-violet-700" : "bg-brand-tint text-brand"}`}>{a.kind === "Leave" ? <CalendarOff className="h-3 w-3" aria-hidden /> : <Clock className="h-3 w-3" aria-hidden />}{a.kind}</span>
                      <span className="truncate">{a.detail}</span>
                    </p>
                  </div>
                  <div className="ml-auto flex flex-shrink-0 gap-2">
                    {a.kind === "Timesheet" && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          setRejectingKey(rejectingKey === k ? null : k)
                          setReason("")
                        }}
                        className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white text-[13px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        {rejectingKey === k ? <X className="h-4 w-4" aria-hidden /> : null}
                        <span className={rejectingKey === k ? "hidden sm:inline" : ""}>
                          {rejectingKey === k ? "Cancel" : "Reject"}
                        </span>
                        {rejectingKey === k && <span className="sr-only sm:hidden">Cancel</span>}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => approve(a)}
                      className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-600 text-white text-[13px] font-semibold hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <Check className="h-4 w-4" aria-hidden />
                      <span className="hidden sm:inline">Approve</span>
                      <span className="sr-only sm:hidden">Approve {a.employeeName}</span>
                    </button>
                  </div>
                </div>
                {a.kind === "Timesheet" && rejectingKey === k && (
                  <div className="mt-3 flex flex-col sm:flex-row gap-2 sm:pl-12">
                    <label htmlFor={`reason-${k}`} className="sr-only">Reason for sending back</label>
                    <input
                      id={`reason-${k}`}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      maxLength={500}
                      placeholder="Why is it being sent back? The employee will see this."
                      className="h-10 min-w-0 flex-1 rounded-xl border border-red-200 bg-white px-3 text-sm text-ink focus:border-red-400 focus:outline-none focus:ring-2 focus:ring-red-100"
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={pending || reason.trim().length < 3}
                      onClick={() => sendBack(a)}
                      className="h-10 px-4 rounded-full bg-red-600 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      Send back
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {items.length > MAX && (
          <Link href={`/${orgSlug}/people/approvals`} className="mt-3 flex items-center justify-center gap-1 rounded-xl border border-dashed border-line py-2.5 text-sm font-semibold text-brand hover:bg-brand-tint/40">
            See {items.length - MAX} more in Approvals <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        )}
        </>
      )}
    </Panel>
  )
}

/* ---------- Headcount by department ---------- */

// Steel blue shades for the composition bar, darkest = biggest
const SHADES = ["#2e4a75", "#3a5a8c", "#6b86b3", "#9db8e0", "#c9d8ee"]

function HeadcountByDepartment({
  rows,
}: {
  rows: DashboardData["headcountByDepartment"]
}) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  const total = Math.max(1, rows.reduce((n, r) => n + r.count, 0))
  const shown = rows
  return (
    <Panel
      title="By department"
      icon={Users}
      aside={rows.length > 0 ? <span className="text-xs text-muted">{rows.length} departments</span> : undefined}
    >
      {rows.length === 0 ? (
        <Empty>No employees yet.</Empty>
      ) : (
        <>
        {/* How the company splits: top departments as one bar */}
        <div className="mb-4">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-page" role="img" aria-label="Share of headcount by department">
            {rows.slice(0, 5).map((r, i) => (
              <span
                key={r.name}
                title={`${r.name}: ${r.count}`}
                className="h-full border-r-2 border-white last:border-r-0"
                style={{ width: `${(r.count / total) * 100}%`, backgroundColor: SHADES[i] }}
              />
            ))}
          </div>
          <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1">
            {rows.slice(0, 5).map((r, i) => (
              <li key={r.name} className="flex items-center gap-1.5 text-xs text-muted">
                <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: SHADES[i] }} aria-hidden />
                <span className="max-w-[9rem] truncate">{r.name}</span>
                <span className="font-medium text-ink tabular-nums">{Math.round((r.count / total) * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
        <ul className="space-y-3 max-h-96 xl:max-h-none overflow-y-auto xl:overflow-visible pr-1">
          {shown.map((r) => (
            <li key={r.name}>
              <div className="flex items-baseline justify-between gap-3 mb-1">
                <span className="text-sm text-ink truncate">{r.name}</span>
                <span className="text-sm text-ink tabular-nums">
                  <span className="font-semibold">{r.count}</span>
                  <span className="ml-1.5 text-xs text-muted">{Math.round((r.count / total) * 100)}%</span>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-page overflow-hidden" aria-hidden>
                <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round((r.count / max) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
        </>
      )}
    </Panel>
  )
}

/* ---------- Celebrations ---------- */

function NameChips({ names, empty }: { names: string[]; empty: string }) {
  const [showAll, setShowAll] = useState(false)
  const LIMIT = 6
  if (names.length === 0) return <p className="text-sm text-muted">{empty}</p>
  const shown = showAll ? names : names.slice(0, LIMIT)
  return (
    <ul className="flex flex-wrap gap-1.5">
      {shown.map((n) => (
        <li key={n} className="rounded-full bg-white px-2.5 py-1 text-[13px] text-ink ring-1 ring-inset ring-line">
          {n}
        </li>
      ))}
      {names.length > LIMIT && (
        <li>
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            aria-expanded={showAll}
            className="text-[13px] font-semibold text-brand rounded-full px-2.5 py-1 hover:bg-brand-tint"
          >
            {showAll ? "Show fewer" : `+${names.length - LIMIT} more`}
          </button>
        </li>
      )}
    </ul>
  )
}

function Celebrations({
  birthdays,
  newHires,
}: DashboardData["celebrations"]) {
  return (
    <Panel title="Celebrations" icon={PartyPopper}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
        <div className="rounded-xl bg-page/60 p-3.5">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink mb-2.5">
            <Cake className="h-4 w-4 text-brand" aria-hidden /> Birthdays this week
          </p>
          <NameChips names={birthdays} empty="No birthdays this week." />
        </div>
        <div className="rounded-xl bg-page/60 p-3.5">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink mb-2.5">
            <Users className="h-4 w-4 text-brand" aria-hidden /> New hires
          </p>
          <NameChips names={newHires} empty="No new hires recently." />
        </div>
      </div>
    </Panel>
  )
}
