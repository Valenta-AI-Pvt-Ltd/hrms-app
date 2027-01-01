"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertTriangle, Calculator, Check, CircleX, Scale, Search } from "lucide-react"
import { mainBtn, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { acceptPayrollWarning, calculatePayroll } from "@/server/actions/payroll/runs"
import type { Issues, Run } from "@/server/payroll/runs"
import { ApprovalBox } from "./approval"
import { CompareOld } from "./compare-old"
import { MonthTabs, RUN_STATUS } from "./months"
import { PublishBox } from "./payslip-view"
import { RunPersonPanel } from "./run-person"

type Filter = { q: string; show: string }
type Issue = Issues["issues"][number]
const box = "h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink"

/** run is null for an HR manager, who sees only the problems, and before the first calculation. */
export function PayrollRunView({ orgSlug, month, superAdmin, periodId, inputsOpen, run: r, issues, filter, admin }: { orgSlug: string; month: string; superAdmin: boolean; periodId: string | null; inputsOpen: boolean; run: Run | null; issues: Issues; filter: Filter; admin: boolean }) {
  const router = useRouter(), show = useDisplay(), { pending, message, run } = useRun()
  const [open, setOpen] = useState<string | null>(null), [compare, setCompare] = useState(false)
  const base = `/${orgSlug}/payroll/months/${month}/run`, running = issues.status === "CALCULATING", may = admin && !running && [null, "DRAFT", "FAILED", "REVIEW"].includes(issues.status)
  const go = (change: Partial<Filter & { page: string }>) => { const q = new URLSearchParams(Object.entries({ ...filter, ...change }).filter(([, v]) => v)); return `${base}${q.size ? `?${q}` : ""}` }
  const calculate = (employeeIds?: string[]) => run(() => calculatePayroll(orgSlug, { periodId, employeeIds }), () => { setOpen(null); router.refresh() })
  const waiting = issues.issues.filter((i) => !i.accepted), blocking = waiting.filter((i) => i.level === "BLOCKING"), warnings = waiting.filter((i) => i.level === "WARNING")

  return (
    <div className="space-y-3">
      <MonthTabs orgSlug={orgSlug} month={month} page="run" />
      <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-sm">
          <h2 className="text-base font-semibold text-ink">{issues.status ? RUN_STATUS[issues.status] : "Not calculated yet"}</h2>
          {r?.calculatedAt && !running && <span className="text-muted">Calculated {show.dateTime(r.calculatedAt)}</span>}
          {may && periodId && <button type="button" disabled={pending} onClick={() => calculate()} className={`${mainBtn} sm:ml-auto`}><Calculator aria-hidden /> {pending ? "Starting…" : issues.status ? "Calculate again" : "Calculate the salaries"}</button>}
        </div>
        {!issues.status && <p className="mt-2 max-w-2xl text-sm text-muted">{admin ? "This calculates the salary of everybody who works in this month. Nothing is paid, and you can calculate again as often as you want until the approval." : "An HR admin calculates the salaries. The problems to solve then appear here."}</p>}
        {running && issues.runId && (admin ? <Progress key={issues.runId} orgSlug={orgSlug} runId={issues.runId} /> : <p className="mt-2 text-sm text-muted">Reload the page in a minute.</p>)}
        {r && !running && r.people > 0 && (
          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-12">
            {([["People", String(r.people)], ["Gross salary", rupees(r.totals.gross)], ["Deductions", rupees(r.totals.deductions)], ["Net salary", rupees(r.totals.net), r.before ? `last month ${rupees(r.before)}` : undefined], ["Cost for the company", rupees(r.totals.employerCost)]] as [string, string, string?][])
              .map(([k, v, more]) => <div key={k}><dt className="text-[13px] text-muted">{k}</dt><dd className="text-xl font-semibold tabular-nums text-ink">{v}</dd>{more && <dd className="text-xs text-muted">{more}</dd>}</div>)}
          </dl>
        )}
        {r && !running && <p className="mt-3 text-xs text-muted">Nothing is paid from here.</p>}
      </section>
      {r?.changed && !running && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">An input, a salary or a setting changed after the calculation. Calculate again.</p>}
      {r && !running && <ApprovalBox orgSlug={orgSlug} run={r} inputsOpen={inputsOpen} superAdmin={superAdmin} blocking={blocking.length} warnings={warnings.length} />}
      {r && ["LOCKED", "PAID"].includes(issues.status ?? "") && <PublishBox orgSlug={orgSlug} runId={r.id} payslips={r.payslips} />}
      <RunMessage message={message} onlyErrors />

      {!running && issues.status && (
        <div className="grid gap-3 lg:grid-cols-2">
          <IssueList title="Must be solved" empty="Nothing to solve." issues={blocking} icon={<CircleX className="h-5 w-5 text-red-700" aria-hidden />} />
          <IssueList title="Please check" empty="No warnings are left." issues={warnings} icon={<AlertTriangle className="h-5 w-5 text-amber-700" aria-hidden />}
            accept={may && !pending && issues.status === "REVIEW" ? (i) => { const reason = window.prompt(`${i.name}: ${i.message}\n\nWhy is this right?`, ""); if (reason !== null) run(() => acceptPayrollWarning(orgSlug, { issueId: i.id, reason }), () => router.refresh()) } : undefined} />
        </div>
      )}

      {r && !running && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <form className="relative min-w-52 flex-1 sm:max-w-xs" onSubmit={(e) => { e.preventDefault(); router.push(go({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() })) }}>
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden />
              <input name="q" key={filter.q} defaultValue={filter.q} aria-label="Search by name or code" placeholder="Name or code, then Enter" className={`${box} w-full pl-9`} />
            </form>
            <select aria-label="Which people" value={filter.show} onChange={(e) => router.push(go({ show: e.target.value }))} className={box}><option value="">Everybody</option><option value="BLOCKING">With a problem to solve</option><option value="WARNING">With a warning</option></select>
            {r.people > 0 && <button type="button" className={`${plainBtn} sm:ml-auto`} onClick={() => setCompare(true)}><Scale aria-hidden /> Compare with the old payroll</button>}
          </div>
          <div className="relative overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead className="border-b border-line bg-page text-[13px] text-muted"><tr><th className="px-4 py-3 font-semibold">Person</th><th className="px-3 py-3 text-right font-semibold">Paid days</th><th className="px-3 py-3 text-right font-semibold">Gross salary</th><th className="px-3 py-3 text-right font-semibold">Deductions</th><th className="px-3 py-3 text-right font-semibold">Net salary</th><th className="px-3 py-3 text-right font-semibold">Last month</th><th className="px-3 py-3"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody className="divide-y divide-line">
                {r.rows.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3"><p className="font-semibold text-ink">{p.name}</p><p className="text-xs text-muted">{p.code}{p.blocking > 0 && <span className="ml-2 font-semibold text-red-700">{p.blocking} to solve</span>}{p.warnings > 0 && <span className="ml-2 font-semibold text-amber-800">{p.warnings} to check</span>}</p></td>
                    {p.ok ? <>
                      <td className="px-3 py-3 text-right tabular-nums">{p.paidDays}{p.unpaidDays !== "0" && <p className="text-xs text-muted">{p.unpaidDays} unpaid</p>}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{rupees(p.gross)}</td><td className="px-3 py-3 text-right tabular-nums">{rupees(p.deductions)}</td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-ink">{rupees(p.net)}</td><td className="px-3 py-3 text-right tabular-nums text-muted">{p.change ? `${p.change.startsWith("-") ? "" : "+"}${p.change}%` : ""}</td>
                    </> : <td colSpan={5} className="px-3 py-3 text-muted">No salary until the problem is solved</td>}
                    <td className="px-3 py-3 text-right"><button type="button" disabled={pending} className={plainBtn} aria-label={`Open the calculation of ${p.name}`} onClick={() => setOpen(p.id)}>Open</button></td>
                  </tr>
                ))}
                {!r.rows.length && <tr><td colSpan={7} className="px-4 py-12 text-center text-muted">Nobody here. Change the search or the filter.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
            <span>{r.found} {r.found === 1 ? "person" : "people"}</span>
            {r.pages > 1 && <nav aria-label="Pages" className="flex items-center gap-2">{r.page > 1 && <Link className={plainBtn} href={go({ page: String(r.page - 1) })}>Back</Link>}<span>Page {r.page} of {r.pages}</span>{r.page < r.pages && <Link className={plainBtn} href={go({ page: String(r.page + 1) })}>Next</Link>}</nav>}
          </div>
        </>
      )}
      {compare && r && <CompareOld orgSlug={orgSlug} runId={r.id} onClose={() => setCompare(false)} />}
      {open && issues.runId && <RunPersonPanel orgSlug={orgSlug} runId={issues.runId} employeeId={open} pending={pending} onAgain={may && issues.status === "REVIEW" ? () => calculate([open]) : undefined} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** Asks how far it is. The question itself also restarts work that a stopped server left behind. */
function Progress({ orgSlug, runId }: { orgSlug: string; runId: string }) {
  const router = useRouter(), [p, setP] = useState({ total: 0, done: 0 }), [lost, setLost] = useState(false)
  useEffect(() => {
    let stop = false, timer: ReturnType<typeof setTimeout>
    const ask = async () => {
      let ready = false
      try {
        const res = await fetch(`/api/payroll/runs/${runId}/progress?orgSlug=${encodeURIComponent(orgSlug)}`, { cache: "no-store" })
        if (!res.ok) throw new Error()
        const d = await res.json() as { status: string; total: number; done: number }
        if (stop) return
        setLost(false); setP(d); ready = d.status !== "CALCULATING"
      } catch { if (!stop) setLost(true) }
      if (stop) return
      if (ready) router.refresh()
      timer = setTimeout(ask, 2000)
    }
    void ask()
    return () => { stop = true; clearTimeout(timer) }
  }, [orgSlug, runId, router])
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0
  return (
    <div className="mt-4 max-w-md">
      <div role="progressbar" aria-label="Calculation" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-page"><div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${pct}%` }} /></div>
      <p className="mt-2 text-sm text-muted">{lost ? "No connection. Nothing is lost, and this page tries again." : `${pct}% done. You can leave this page: open it again to see the result.`}</p>
    </div>
  )
}

const MANY = 5
/** The same problem of many people is one line, so 500 people without a rule do not fill the page. */
function IssueList({ title, empty, issues, icon, accept }: { title: string; empty: string; issues: Issue[]; icon: React.ReactNode; accept?: (i: Issue) => void }) {
  const [all, setAll] = useState<string[]>([])
  const groups = [...new Set(issues.map((i) => i.message))].map((m) => issues.filter((i) => i.message === m)).sort((a, b) => b.length - a.length)
  return (
    <section className="rounded-2xl border border-line bg-white p-4 text-sm sm:p-5">
      <h3 className="flex items-center gap-2 font-semibold text-ink">{issues.length ? icon : <Check className="h-5 w-5 text-emerald-700" aria-hidden />}{title}{issues.length > 0 && <span className="tabular-nums text-muted">({issues.length})</span>}</h3>
      {!issues.length && <p className="mt-2 text-muted">{empty}</p>}
      <ul className="mt-3 max-h-96 space-y-3 overflow-y-auto">
        {groups.map((g) => {
          const key = g[0].message, list = all.includes(key) ? g : g.slice(0, MANY)
          return (
            <li key={key}>
              <p className="text-ink">{key}</p>
              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
                {list.map((i) => <li key={i.id}>{i.name ?? "Everybody"}{accept && <button type="button" aria-label={`Accept the warning of ${i.name}`} onClick={() => accept(i)} className="ml-1.5 font-semibold text-brand hover:underline">Accept</button>}</li>)}
                {g.length > list.length && <li><button type="button" onClick={() => setAll([...all, key])} className="font-semibold text-brand hover:underline">and {g.length - list.length} more</button></li>}
              </ul>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
