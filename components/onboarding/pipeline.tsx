"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Download, Plus, Search } from "lucide-react"
import { AddDrawer, type ManagerChoice, type TemplateChoice } from "@/components/onboarding/add-drawer"
import { Bar, Figures, Table, Tag } from "@/components/it-assets/parts"
import { mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { ONBOARDING_STAGES, STAGE, type OnboardingStage } from "@/lib/joiners"
import { remindAction, resendLinkAction, sendLinkAction } from "@/server/actions/joiners"
import { cn } from "@/lib/utils"

export type Row = {
  id: string; name: string; email: string; designation: string | null; location: string | null
  joining: string | null; joiningText: string; stage: OnboardingStage; progress: number
  docsVerified: number; docsRequired: number; manager: string | null; next: { label: string; action: string }; added: string
}

const DAY = 24 * 60 * 60 * 1000
const soon = (iso: string | null) => !!iso && new Date(iso).getTime() - Date.now() < 14 * DAY && new Date(iso).getTime() - Date.now() > -DAY

export function Pipeline({ orgSlug, rows, counts, managers, templates }: { orgSlug: string; rows: Row[]; counts: Record<OnboardingStage, number>; managers: ManagerChoice[]; templates: TemplateChoice[] }) {
  const router = useRouter()
  const { pending, message, run } = useRun()
  const [q, setQ] = useState("")
  const [stage, setStage] = useState<OnboardingStage | "all">("all")
  const [adding, setAdding] = useState(false)

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return rows.filter((r) =>
      (stage === "all" || r.stage === stage) &&
      (!needle || [r.name, r.email, r.designation ?? ""].some((s) => s.toLowerCase().includes(needle)))
    )
  }, [rows, q, stage])

  const figures = [
    { label: "Waiting on candidate", value: counts.INVITED + counts.FILLING_IN + counts.CHANGES_REQUESTED, note: "Invited, filling in or re-doing" },
    { label: "To review", value: counts.SUBMITTED, note: "Submitted, awaiting your check", alert: counts.SUBMITTED > 0 },
    { label: "Ready to convert", value: counts.READY, note: "All documents verified" },
    { label: "Joining soon", value: rows.filter((r) => r.stage !== "CONVERTED" && soon(r.joining)).length, note: "In the next 14 days" },
  ]

  // Dev helper: the server puts the pre-onboarding link in the result message when email is off,
  // so log it to the browser console to make local testing easy.
  const withLog = (label: string, p: Promise<{ ok: boolean; message?: string }>) => p.then((res) => { console.log(`[onboarding] ${label} →`, res.message); return res })
  const act = (r: Row) => {
    if (r.next.action === "send_link") return run(() => withLog("send link", sendLinkAction(orgSlug, r.id)), () => router.refresh())
    if (r.next.action === "resend_link") return run(() => withLog("resend link", resendLinkAction(orgSlug, r.id)), () => router.refresh())
    if (r.next.action === "remind") return run(() => remindAction(orgSlug, r.id), () => router.refresh())
    router.push(`/${orgSlug}/onboarding/${r.id}`) // review / convert / view profile
  }

  return (
    <div className="space-y-5">
      <Figures items={figures} />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative max-w-xs flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or role" aria-label="Search candidates" className="h-10 w-full rounded-full border border-gray-300 bg-white pl-9 pr-3 text-sm text-ink placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand/20" />
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/api/export/onboarding-candidates?orgSlug=${orgSlug}`} className={plainBtn}><Download className="h-4 w-4" aria-hidden /> Export</Link>
          <button type="button" onClick={() => setAdding(true)} className={mainBtn}><Plus className="h-4 w-4" aria-hidden /> Add candidate</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Chip on={stage === "all"} onClick={() => setStage("all")}>All <span className="tabular-nums opacity-70">{rows.length}</span></Chip>
        {ONBOARDING_STAGES.map((s) => (
          <Chip key={s} on={stage === s} onClick={() => setStage(s)}>{STAGE[s].label} <span className="tabular-nums opacity-70">{counts[s]}</span></Chip>
        ))}
      </div>

      <RunMessage message={message} onlyErrors />

      <Table label="Candidates" heads={["Candidate", "Role & location", "Joining", "Stage", "Progress", "Docs", "Manager", "Next step"]} width="min-w-[64rem]" empty={shown.length ? null : "No candidates match."}>
        {shown.map((r) => (
          <tr key={r.id} className="align-middle">
            <td>
              <Link href={`/${orgSlug}/onboarding/${r.id}`} className="group block">
                <span className="block font-semibold text-ink group-hover:text-brand">{r.name}</span>
                <span className="block text-xs text-muted">{r.email}</span>
              </Link>
            </td>
            <td><span className="block text-ink">{r.designation ?? "—"}</span><span className="block text-xs text-muted">{r.location ?? "—"}</span></td>
            <td><span className="block text-ink">{r.joiningText}</span>{r.joining && <span className={cn("block text-xs", soon(r.joining) ? "text-amber-700" : "text-muted")}>{sinceText(r.joining)}</span>}</td>
            <td><Tag tone={STAGE[r.stage].tone}>{STAGE[r.stage].label}</Tag><span className="mt-1 block text-xs text-muted">{STAGE[r.stage].waiting}</span></td>
            <td className="w-28"><span className="mb-1 block text-xs tabular-nums text-muted">{r.progress}%</span><Bar percent={r.progress} /></td>
            <td className="tabular-nums text-muted">{r.docsVerified} of {r.docsRequired}</td>
            <td className="text-muted">{r.manager ?? "—"}</td>
            <td>
              <button type="button" disabled={pending} onClick={() => act(r)} className={cn("inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold disabled:opacity-60", r.stage === "SUBMITTED" || r.stage === "READY" ? "bg-brand text-white hover:bg-brand-dark" : "border border-gray-300 bg-white text-ink hover:bg-page")}>
                {r.next.label}
              </button>
            </td>
          </tr>
        ))}
      </Table>

      {adding && <AddDrawer orgSlug={orgSlug} managers={managers} templates={templates} onClose={() => setAdding(false)} onSaved={() => router.refresh()} />}
    </div>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold", on ? "border-ink bg-ink text-white" : "border-line bg-white text-muted hover:text-ink")}>
      {children}
    </button>
  )
}

function sinceText(iso: string) {
  const days = Math.round((new Date(iso).getTime() - Date.now()) / DAY)
  if (days === 0) return "Joins today"
  if (days < 0) return `${-days} day${days === -1 ? "" : "s"} ago`
  return `in ${days} day${days === 1 ? "" : "s"}`
}
