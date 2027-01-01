"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Check, Search, Upload, X } from "lucide-react"
import { mainBtn, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { decideSalaryRequests, takeBackSalary } from "@/server/actions/payroll/salaries"
import type { listSalaries, SalaryRow } from "@/server/payroll/salaries"
import { ImportSalaries } from "./import-salaries"
import { SalaryPanel, type StructureChoice } from "./salary-panel"

type List = Awaited<ReturnType<typeof listSalaries>>
type Filter = { q: string; department: string; status: string }
const box = "h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink"

export function SalaryTable({ orgSlug, list, filter, structures, today }: { orgSlug: string; list: List; filter: Filter; structures: StructureChoice[]; today: string }) {
  const router = useRouter(), { pending, message, run } = useRun(), show = useDisplay()
  const [open, setOpen] = useState<SalaryRow | null>(null)
  const [importing, setImporting] = useState(false)
  const [chosen, setChosen] = useState<string[]>([])
  const base = `/${orgSlug}/payroll/salaries`, day = (d: string) => show.day(d)
  const go = (change: Partial<Filter & { page: string }>) => {
    const q = new URLSearchParams(Object.entries({ ...filter, ...change }).filter(([, v]) => v))
    return `${base}${q.size ? `?${q}` : ""}`
  }
  // Only a Super Admin. Not the own salary, and not the own request unless the company allows one person. The server checks the same.
  const mayDecide = (r: SalaryRow) => list.mayDecide && !!r.waiting && !r.self && (!r.waiting.mine || list.onePerson)
  const ids = list.rows.flatMap((r) => (r.waiting && mayDecide(r) ? [r.waiting.id] : [])), picked = chosen.filter((id) => ids.includes(id))
  const decide = (assignmentIds: string[], approve: boolean) => {
    let note: string | undefined
    if (approve) { if (!window.confirm(assignmentIds.length === 1 ? "Approve this salary? It cannot be changed after that." : `Approve ${assignmentIds.length} salaries? They cannot be changed after that.`)) return }
    else { const n = window.prompt("Why do you reject it?", ""); if (n === null) return; note = n }
    run(() => decideSalaryRequests(orgSlug, { assignmentIds, approve, note }), () => { setChosen([]); router.refresh() })
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <form className="relative min-w-52 flex-1 sm:max-w-xs" onSubmit={(e) => { e.preventDefault(); router.push(go({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() })) }}>
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden />
          <input name="q" key={filter.q} defaultValue={filter.q} aria-label="Search by name or code" placeholder="Name or code, then Enter" className={`${box} w-full pl-9`} />
        </form>
        <select aria-label="Department" value={filter.department} onChange={(e) => router.push(go({ department: e.target.value }))} className={box}>
          <option value="">All departments</option>
          {list.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select aria-label="State of the salary" value={filter.status} onChange={(e) => router.push(go({ status: e.target.value }))} className={box}>
          <option value="">Everybody</option>
          <option value="NONE">No salary yet ({list.without})</option>
          <option value="WAITING">Waiting for approval ({list.waiting})</option>
          <option value="SET">Has a salary</option>
        </select>
        {structures.length > 0 && <button type="button" onClick={() => setImporting(true)} className={`${plainBtn} ml-auto`}><Upload aria-hidden /> Import from a file</button>}
      </div>

      {structures.length === 0 && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Start with a salary structure. It says how a CTC is split into basic, HRA and other parts. <Link href={`/${orgSlug}/payroll/structures`} className="font-semibold underline">Add a structure</Link>
        </p>
      )}
      <RunMessage message={message} />
      {picked.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-brand-tint px-4 py-3 text-sm">
          <span className="mr-auto font-semibold">{picked.length} chosen</span>
          <button type="button" disabled={pending} onClick={() => decide(picked, true)} className={mainBtn}><Check aria-hidden /> Approve</button>
          <button type="button" disabled={pending} onClick={() => decide(picked, false)} className={plainBtn}><X aria-hidden /> Reject</button>
        </div>
      )}

      <div className="relative overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b border-line bg-page text-[13px] text-muted">
            <tr>
              <th className="w-10 px-3 py-3"><input type="checkbox" aria-label="Choose all requests on this page" disabled={!ids.length} checked={ids.length > 0 && picked.length === ids.length} onChange={(e) => setChosen(e.target.checked ? ids : [])} /></th>
              <th className="px-3 py-3 font-semibold">Person</th><th className="px-3 py-3 font-semibold">Department</th><th className="px-3 py-3 text-right font-semibold">Yearly CTC</th>
              <th className="px-3 py-3 font-semibold">Structure</th><th className="px-3 py-3 font-semibold">Waiting for approval</th><th className="px-3 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-3 py-3">{r.waiting && mayDecide(r) && <input type="checkbox" aria-label={`Choose ${r.name}`} checked={picked.includes(r.waiting.id)} onChange={(e) => setChosen(e.target.checked ? [...picked, r.waiting!.id] : picked.filter((x) => x !== r.waiting!.id))} />}</td>
                <td className="px-3 py-3"><p className="font-semibold text-ink">{r.name}</p><p className="text-xs text-muted">{r.code}</p></td>
                <td className="px-3 py-3 text-muted">{r.department ?? "None"}</td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {r.now ? <><p className="font-semibold text-ink">{rupees(r.now.ctc)}</p><p className="text-xs text-muted">from {day(r.now.from)}</p></> : <span className="text-muted">No salary</span>}
                  {r.next && <p className="mt-1 text-xs text-brand-dark">{rupees(r.next.ctc)} from {day(r.next.from)}</p>}
                </td>
                <td className="px-3 py-3 text-muted">{r.now?.structure ?? r.next?.structure ?? ""}</td>
                <td className="px-3 py-3">
                  {r.waiting && (
                    <div className="space-y-1">
                      <p className="font-semibold tabular-nums text-ink">{rupees(r.waiting.ctc)} {r.waiting.change && <span className="font-normal text-muted">({r.waiting.change})</span>}</p>
                      <p className="text-xs text-muted">from {day(r.waiting.from)} · {r.waiting.mine ? "you" : r.waiting.by}: {r.waiting.reason}</p>
                      {!r.self && (
                        <div className="flex flex-wrap gap-3 text-[13px] font-semibold">
                          {mayDecide(r) && <button type="button" disabled={pending} onClick={() => decide([r.waiting!.id], true)} className="text-emerald-700 hover:underline disabled:opacity-60">Approve</button>}
                          {mayDecide(r) && <button type="button" disabled={pending} onClick={() => decide([r.waiting!.id], false)} className="text-red-700 hover:underline disabled:opacity-60">Reject</button>}
                          <button type="button" disabled={pending} onClick={() => run(() => takeBackSalary(orgSlug, { assignmentId: r.waiting!.id }), () => router.refresh())} className="text-muted hover:underline disabled:opacity-60">Take back</button>
                        </div>
                      )}
                    </div>
                  )}
                </td>
                <td className="px-3 py-3 text-right"><button type="button" onClick={() => setOpen(r)} className={plainBtn} aria-label={`Open the salary of ${r.name}`}>Open</button></td>
              </tr>
            ))}
            {!list.rows.length && <tr><td colSpan={7} className="px-4 py-12 text-center text-muted">Nobody here. Change the search or the filters.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
        <span>{list.total} {list.total === 1 ? "person" : "people"}. Contractors and consultants are not paid here.</span>
        {list.pages > 1 && (
          <nav aria-label="Pages" className="flex items-center gap-2">
            {list.page > 1 && <Link className={plainBtn} href={go({ page: String(list.page - 1) })}>Back</Link>}
            <span>Page {list.page} of {list.pages}</span>
            {list.page < list.pages && <Link className={plainBtn} href={go({ page: String(list.page + 1) })}>Next</Link>}
          </nav>
        )}
      </div>
      {open && <SalaryPanel key={open.id} orgSlug={orgSlug} person={open} structures={structures} today={today} onClose={() => { setOpen(null); router.refresh() }} />}
      {importing && <ImportSalaries orgSlug={orgSlug} onClose={() => { setImporting(false); router.refresh() }} />}
    </div>
  )
}
