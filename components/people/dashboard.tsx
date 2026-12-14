"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useState, useTransition } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import {
  Users, Briefcase, CalendarOff, Clock, Check, Cake, PartyPopper, Sparkles, ArrowUp, Inbox, ChevronDown, X,
} from "lucide-react"
import type { DashboardData } from "@/server/employees-dashboard"
import { approveItem } from "@/server/actions/dashboard"
import { rejectTimesheet } from "@/server/actions/timesheet-review"

/* ---------- Tabs (used by people/layout.tsx) ---------- */

export function PeopleTabs({ orgSlug, canManage, canApprove }: { orgSlug: string; canManage: boolean; canApprove: boolean }) {
  const pathname = usePathname()
  const base = `/${orgSlug}/people`
  const all = [
    { label: "Dashboard", href: base, show: canManage },
    { label: "Directory", href: `${base}/directory`, show: true },
    { label: "Org chart", href: `${base}/org-chart`, show: true },
    { label: "Approvals", href: `${base}/approvals`, show: canApprove },
    { label: "Reports", href: `${base}/reports`, show: canManage },
  ]
  const tabs = all.filter((t) => t.show)

  // Profile pages (/people/<id>) do not show the tab bar
  if (!all.some((t) => t.href === pathname)) return null

  return (
    <nav
      aria-label="People sections"
      className="-mx-4 sm:mx-0 mb-6 px-4 sm:px-0 flex gap-1 sm:gap-6 border-b border-line overflow-x-auto [scrollbar-width:none]"
    >
      {tabs.map((t) => {
        const active = pathname === t.href
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px whitespace-nowrap px-2 sm:px-0 pb-3 pt-1 text-sm border-b-2 transition-colors ${
              active
                ? "border-brand font-semibold text-brand"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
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
        className="h-10 w-full sm:w-auto sm:min-w-[180px] appearance-none rounded-lg border border-gray-300 bg-white pl-3 pr-9 text-sm text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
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
}: {
  departments: string[]
  locations: string[]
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

  return (
    <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
      <Select label="Department" value={sp.get("department") ?? ""} onChange={(v) => set("department", v)}>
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
    <section className="bg-white border border-line rounded-2xl flex flex-col">
      <div className="flex items-center gap-3 px-5 py-4 border-b border-line">
        <span className="h-9 w-9 rounded-lg bg-brand-tint text-brand flex items-center justify-center flex-shrink-0">
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <h2 className="text-base font-semibold text-ink flex-1 min-w-0 truncate">{title}</h2>
        {aside}
      </div>
      <div className="px-5 py-4 flex-1">{children}</div>
    </section>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-4 text-sm text-muted text-center">{children}</p>
}

/* ---------- KPI card ---------- */

function StatCard({
  label,
  value,
  sub,
  icon: Icon,
}: {
  label: string
  value: number
  sub: string
  icon: React.ComponentType<{ className?: string }>
}) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-muted">{label}</span>
        <span className="h-9 w-9 rounded-lg bg-brand-tint text-brand flex items-center justify-center flex-shrink-0">
          <Icon className="h-[18px] w-[18px]" />
        </span>
      </div>
      <p className="mt-2 text-[26px] sm:text-[30px] font-semibold text-ink leading-none tabular-nums">
        {value.toLocaleString("en-IN")}
      </p>
      <p className="mt-1.5 text-xs text-muted">{sub}</p>
    </div>
  )
}

/* ---------- Main dashboard ---------- */

export function DashboardView({
  data,
  orgSlug,
}: {
  data: DashboardData
  orgSlug: string
}) {
  return (
    <div className="space-y-5 sm:space-y-6">
      <FilterBar departments={data.departments} locations={data.locations} />

      <section aria-label="Key figures" className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Headcount" value={data.headcount} sub={`${data.newThisMonth} new this month`} icon={Users} />
        <StatCard label="Working today" value={data.workingToday} sub={`${data.workingFromHome} from home`} icon={Briefcase} />
        <StatCard label="On leave" value={data.onLeave} sub={`${data.onLeaveInMyTeam} in your team`} icon={CalendarOff} />
        <StatCard label="Yet to check in" value={data.yetToCheckIn} sub={`as of ${data.asOf}`} icon={Clock} />
      </section>

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <ApprovalsInbox items={data.approvals} orgSlug={orgSlug} />
        </div>
        <div className="lg:col-span-2">
          <HeadcountByDepartment rows={data.headcountByDepartment} />
        </div>
      </div>

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <Celebrations {...data.celebrations} />
        </div>
        <div className="lg:col-span-3">
          <AskHrAi orgSlug={orgSlug} />
        </div>
      </div>
    </div>
  )
}

/* ---------- Approvals inbox ---------- */

function initialsOf(name: string) {
  return name.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase()
}

function ApprovalsInbox({
  items,
  orgSlug,
}: {
  items: DashboardData["approvals"]
  orgSlug: string
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState("")
  const [rejectingKey, setRejectingKey] = useState<string | null>(null)
  const [reason, setReason] = useState("")

  function approve(a: DashboardData["approvals"][number]) {
    setError("")
    startTransition(async () => {
      const res = await approveItem(a.kind, a.id, orgSlug)
      if (!res.ok) setError(res.message ?? "Failed")
    })
  }

  function sendBack(a: DashboardData["approvals"][number]) {
    setError("")
    startTransition(async () => {
      const res = await rejectTimesheet(orgSlug, a.id, reason)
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
        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-brand-tint text-brand whitespace-nowrap">
          {items.length} pending
        </span>
      }
    >
      {error && (
        <div role="alert" className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {items.length === 0 ? (
        <Empty>Nothing pending. You&apos;re all caught up.</Empty>
      ) : (
        <ul className="-my-1 divide-y divide-line">
          {items.map((a) => {
            const k = a.kind + a.id
            return (
              <li key={k} className="py-3">
                <div className="flex items-center gap-3">
                  <span className="h-9 w-9 rounded-full bg-page text-ink text-xs font-bold flex items-center justify-center flex-shrink-0">
                    {initialsOf(a.employeeName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink truncate">{a.employeeName}</p>
                    <p className="text-xs text-muted truncate">
                      <span className="font-medium text-brand">{a.kind}</span> · {a.detail}
                    </p>
                  </div>
                  <div className="flex flex-shrink-0 gap-2">
                    {a.kind === "Timesheet" && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          setRejectingKey(rejectingKey === k ? null : k)
                          setReason("")
                        }}
                        className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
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
                      className="h-9 px-3 sm:px-4 inline-flex items-center gap-1.5 rounded-lg bg-brand text-white text-sm font-semibold hover:bg-brand-dark disabled:opacity-60"
                    >
                      <Check className="h-4 w-4" aria-hidden />
                      <span className="hidden sm:inline">Approve</span>
                      <span className="sr-only sm:hidden">Approve {a.employeeName}</span>
                    </button>
                  </div>
                </div>
                {rejectingKey === k && (
                  <div className="mt-3 flex flex-col sm:flex-row gap-2 sm:pl-12">
                    <label htmlFor={`reason-${k}`} className="sr-only">Reason for sending back</label>
                    <input
                      id={`reason-${k}`}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      maxLength={500}
                      placeholder="Why is it being sent back? The employee will see this."
                      className="h-10 min-w-0 flex-1 rounded-lg border border-red-200 bg-white px-3 text-sm text-ink focus:border-red-400 focus:outline-none focus:ring-2 focus:ring-red-100"
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={pending || reason.trim().length < 3}
                      onClick={() => sendBack(a)}
                      className="h-10 px-4 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      Send back
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

/* ---------- Headcount by department ---------- */

function HeadcountByDepartment({
  rows,
}: {
  rows: DashboardData["headcountByDepartment"]
}) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  return (
    <Panel title="Headcount by department" icon={Users}>
      {rows.length === 0 ? (
        <Empty>No employees yet.</Empty>
      ) : (
        <ul className="space-y-3.5">
          {rows.map((r) => (
            <li key={r.name}>
              <div className="flex items-baseline justify-between gap-3 mb-1.5">
                <span className="text-sm text-ink truncate">{r.name}</span>
                <span className="text-sm font-semibold text-ink tabular-nums">{r.count}</span>
              </div>
              <div className="h-2 rounded-full bg-page overflow-hidden" aria-hidden>
                <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round((r.count / max) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

/* ---------- Celebrations ---------- */

function NameChips({ names, empty }: { names: string[]; empty: string }) {
  if (names.length === 0) return <p className="text-sm text-muted">{empty}</p>
  return (
    <ul className="flex flex-wrap gap-2">
      {names.map((n) => (
        <li key={n} className="text-sm font-medium text-ink bg-page rounded-full px-3 py-1">
          {n}
        </li>
      ))}
    </ul>
  )
}

function Celebrations({
  birthdays,
  newHires,
}: DashboardData["celebrations"]) {
  return (
    <Panel title="Celebrations" icon={PartyPopper}>
      <div className="space-y-5">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-muted mb-2">
            <Cake className="h-4 w-4 text-brand" aria-hidden /> Birthdays this week
          </p>
          <NameChips names={birthdays} empty="No birthdays this week." />
        </div>
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-muted mb-2">
            <Users className="h-4 w-4 text-brand" aria-hidden /> New hires
          </p>
          <NameChips names={newHires} empty="No new hires recently." />
        </div>
      </div>
    </Panel>
  )
}

/* ---------- Ask HR AI ---------- */

const QUICK = ["Who is on leave this week?", "Headcount by department", "Who joined this month?"]

function AskHrAi({ orgSlug }: { orgSlug: string }) {
  const [q, setQ] = useState("")
  const [answer, setAnswer] = useState("")
  const [status, setStatus] = useState("")
  const [loading, setLoading] = useState(false)

  async function ask(text?: string) {
    const question = (text ?? q).trim()
    if (!question || loading) return
    if (text) setQ(text)
    setLoading(true)
    setAnswer("")
    setStatus("Thinking…")

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, orgSlug, history: [] }),
      })
      if (!res.ok || !res.body) throw new Error("HTTP " + res.status)

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      let full = ""

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        // events end with a blank line; keep any partial event in the buffer
        const parts = buffer.split("\n\n")
        buffer = parts.pop() ?? ""

        for (const part of parts) {
          const line = part.trim()
          if (!line.startsWith("data: ")) continue
          try {
            const event = JSON.parse(line.slice(6))
            if (event.type === "text") {
              full += event.text
              setAnswer(full)
              setStatus("")
            } else if (event.type === "tool_start") {
              setStatus("Looking up data…")
            } else if (event.type === "error") {
              setAnswer(event.message ?? "The assistant failed.")
              setStatus("")
            }
          } catch {
            // ignore malformed events
          }
        }
      }
    } catch {
      setAnswer("Something went wrong. Please try again.")
    } finally {
      setLoading(false)
      setStatus("")
    }
  }

  return (
    <Panel title="Ask HR AI" icon={Sparkles}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          ask()
        }}
        className="flex items-center gap-2 rounded-xl border border-line bg-page p-1.5 focus-within:bg-white focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10 transition-all"
      >
        <label htmlFor="people-ask" className="sr-only">Ask a question about your people</label>
        <input
          id="people-ask"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          disabled={loading}
          placeholder="Who in my team is on leave this week?"
          className="flex-1 min-w-0 bg-transparent px-2.5 py-2 text-[15px] text-ink placeholder:text-gray-400 outline-none focus:outline-none focus-visible:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={loading || !q.trim()}
          aria-label="Ask"
          className="h-10 w-10 rounded-lg bg-brand text-white flex items-center justify-center hover:bg-brand-dark disabled:bg-gray-200 disabled:text-gray-500 flex-shrink-0"
        >
          <ArrowUp className="h-5 w-5" />
        </button>
      </form>

      {!answer && !status && (
        <div className="mt-3 flex flex-wrap gap-2">
          {QUICK.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => ask(s)}
              disabled={loading}
              className="min-h-9 px-3 py-1.5 rounded-full border border-line text-sm text-ink hover:border-brand hover:bg-brand-tint transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {status && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-brand animate-pulse" /> {status}
        </p>
      )}
      {answer && (
        <div className="prose prose-sm mt-3 max-h-72 max-w-none overflow-y-auto rounded-xl border border-line p-4 text-ink [&_table]:w-full [&_table]:text-xs [&_td]:border [&_td]:border-line [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-line [&_th]:px-2 [&_th]:py-1 [&_th]:text-left">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              img: () => null,
              a: ({ children }) => <span>{children}</span>,
            }}
          >
            {answer}
          </ReactMarkdown>
        </div>
      )}
    </Panel>
  )
}
