"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Plus, Search } from "lucide-react"
import { mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { addClaimTypes, sendClaims } from "@/server/actions/payroll/claims"
import type { Claims, ClaimView } from "@/server/payroll/claims"
import { ClaimAmount, ClaimFacts, DecideClaim, StateBadge } from "./my-claims"

export const listBox = "h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink"

/** The filter tabs and the search above a list of claims or loans */
export function ListFilter({ path, show, q, tabs }: { path: string; show: string; q: string; tabs: [string, string, number?][] }) {
  const router = useRouter(), go = (s: string, text: string) => `${path}?${new URLSearchParams({ show: s, ...(text ? { q: text } : {}) })}`
  return (
    <div className="flex flex-wrap items-center gap-2">
      <nav aria-label="Which ones" className="max-w-full overflow-x-auto rounded-xl border border-line bg-white p-1"><ul className="flex">{tabs.map(([k, label, n]) => (
        <li key={k}><Link href={go(k, q)} aria-current={k === show ? "page" : undefined} className={cn("block whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold", k === show ? "bg-brand-tint text-brand-dark" : "text-muted hover:bg-page")}>{label}{n !== undefined ? ` (${n})` : ""}</Link></li>
      ))}</ul></nav>
      <form className="relative min-w-52 flex-1 sm:max-w-xs" onSubmit={(e) => { e.preventDefault(); router.push(go(show, String(new FormData(e.currentTarget).get("q") ?? "").trim())) }}>
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden />
        <input name="q" key={q} defaultValue={q} aria-label="Search by name or code" placeholder="Name or code, then Enter" className={`${listBox} w-full pl-9`} />
      </form>
    </div>
  )
}

export function ClaimsAdmin({ orgSlug, data: d, show, q }: { orgSlug: string; data: Claims; show: string; q: string }) {
  const router = useRouter(), { pending, message, run } = useRun(), [chosen, setChosen] = useState<Set<string>>(new Set()), [periodId, setPeriod] = useState(d.months[0]?.id ?? ""), [deciding, setDeciding] = useState<ClaimView | null>(null)
  const ready = show === "READY", free = d.rows.filter((r) => !r.mine), picked = free.filter((r) => chosen.has(r.id)), all = free.length > 0 && picked.length === free.length
  const ids = (kind: ClaimView["kind"]) => picked.filter((r) => r.kind === kind).map((r) => r.id)
  const toggle = (id: string) => { const next = new Set(chosen); if (!next.delete(id)) next.add(id); setChosen(next) }
  return (
    <div className="space-y-3">
      {!d.types.length && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white p-4 text-sm">
          <p className="max-w-2xl text-ink">People can send claims after you add the kinds of costs that the company pays back. You can change them, and set a limit a month, under Structures.</p>
          <button type="button" disabled={pending} className={mainBtn} onClick={() => run(() => addClaimTypes(orgSlug), () => router.refresh())}><Plus aria-hidden /> Add phone, books and other work costs</button>
        </section>
      )}
      <ListFilter path={`/${orgSlug}/payroll/claims`} show={show} q={q} tabs={[["WAITING", "To decide", d.counts.waiting], ["READY", "To pay", d.counts.ready], ["DONE", "Done"]]} />
      {ready && d.otherCurrency && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Travel claims are not in rupees in your company, so payroll cannot pay them.</p>}
      {ready && d.rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white p-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={all} disabled={!free.length} onChange={() => setChosen(new Set(all ? [] : free.map((r) => r.id)))} /> Choose all</label>
          {d.months.length ? <>
            <label className="flex items-center gap-2 sm:ml-auto">Pay with the salary of <select value={periodId} onChange={(e) => setPeriod(e.target.value)} className={listBox}>{d.months.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
            <button type="button" disabled={pending || !picked.length} className={mainBtn} onClick={() => run(() => sendClaims(orgSlug, { periodId, claimIds: ids("CLAIM"), travelIds: ids("TRAVEL") }), () => { setChosen(new Set()); router.refresh() })}>{pending ? "Sending…" : picked.length ? `Send ${picked.length} to payroll` : "Send to payroll"}</button>
          </> : <p className="text-muted sm:ml-auto">No month takes inputs now. Open one under Months.</p>}
        </div>
      )}
      <RunMessage message={message} />
      <ul className="divide-y divide-line rounded-2xl border border-line bg-white text-sm">
        {d.rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 p-4">
            <div className="flex min-w-0 items-start gap-3">
              {ready && <input type="checkbox" className="mt-1" aria-label={`Choose ${r.type} of ${r.person}`} disabled={r.mine} checked={chosen.has(r.id)} onChange={() => toggle(r.id)} />}
              <ClaimFacts orgSlug={orgSlug} c={r} person />
            </div>
            <div className="flex flex-wrap items-center gap-4">
              {show === "DONE" && <StateBadge status={r.status} />}
              <ClaimAmount c={r} />
              {r.mine ? show !== "DONE" && <span className="text-xs text-muted">Yours. Another admin must do it</span>
                : r.kind === "CLAIM" && (r.status === "PENDING" || r.status === "APPROVED" || r.status === "REJECTED") && <button type="button" className={plainBtn} aria-label={`${r.status === "PENDING" ? "Decide" : "Change"} the claim of ${r.person}`} onClick={() => setDeciding(r)}>{r.status === "PENDING" ? "Decide" : "Change"}</button>}
            </div>
          </li>
        ))}
        {!d.rows.length && <li className="px-4 py-12 text-center text-muted">{q ? "Nothing found. Change the search." : ready ? "No approved claim waits for payment." : show === "WAITING" ? "No claim waits for a decision." : "Nothing here yet."}</li>}
      </ul>
      {d.cut && <p className="text-sm text-muted">Only the newest are shown. Search for a name to see the others.</p>}
      {show !== "WAITING" && <p className="text-sm text-muted">Approved travel claims come from Travel. To take a claim out of a payroll month, open that month under Months.</p>}
      {deciding && <DecideClaim orgSlug={orgSlug} c={deciding} onClose={() => { setDeciding(null); router.refresh() }} />}
    </div>
  )
}
