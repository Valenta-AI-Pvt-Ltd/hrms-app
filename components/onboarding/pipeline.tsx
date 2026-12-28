"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowRight, CalendarClock, ClipboardCheck, Download, FileCheck2, Hourglass, Plus, Search, UserPlus, UserRoundCheck } from "lucide-react"
import { AddDrawer, type ManagerChoice } from "@/components/onboarding/add-drawer"
import { TravelFigures, type TravelFigure } from "@/components/travel/figures"
import { mainBtn, plainBtn } from "@/components/it-assets/panel"
import { Avatar } from "@/components/ui/avatar"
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

export function Pipeline({ orgSlug, rows, counts, managers }: { orgSlug: string; rows: Row[]; counts: Record<OnboardingStage, number>; managers: ManagerChoice[] }) {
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

  const figures: TravelFigure[] = [
    { label: "Waiting on candidate", value: counts.INVITED + counts.FILLING_IN + counts.CHANGES_REQUESTED, note: "Invited, filling in or re-doing", icon: Hourglass, tone: "brand" },
    { label: "To review", value: counts.SUBMITTED, note: "Submitted, awaiting your check", icon: ClipboardCheck, tone: "amber", alert: counts.SUBMITTED > 0 },
    { label: "Ready to convert", value: counts.READY, note: "All documents verified", icon: UserRoundCheck, tone: "green" },
    { label: "Joining soon", value: rows.filter((r) => r.stage !== "CONVERTED" && soon(r.joining)).length, note: "In the next 14 days", icon: CalendarClock, tone: "violet" },
  ]

  // Dev helper: the server puts the pre-onboarding link in the result message when email is off,
  // so log it to the browser console to make local testing easy.
  const act = (r: Row) => {
    if (r.next.action === "send_link") return run(() => sendLinkAction(orgSlug, r.id), () => router.refresh())
    if (r.next.action === "resend_link") return run(() => resendLinkAction(orgSlug, r.id), () => router.refresh())
    if (r.next.action === "remind") return run(() => remindAction(orgSlug, r.id), () => router.refresh())
    router.push(`/${orgSlug}/onboarding/${r.id}`) // review / convert / view profile
  }

  return (
    <div className="space-y-5">
      <TravelFigures items={figures} />

      <div className="@container overflow-hidden rounded-2xl border border-line bg-white">
        {/* Search, stages and the actions */}
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or role" aria-label="Search candidates" className="h-9 w-full rounded-full border border-line bg-page/50 pl-10 pr-3 text-[13px] text-ink placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20" />
            </div>
            <div className="flex items-center gap-2 sm:ml-auto">
              <Link href={`/api/export/onboarding-candidates?orgSlug=${orgSlug}`} className={cn(plainBtn, "flex-1 sm:flex-none")}><Download aria-hidden /> Export</Link>
              <button type="button" onClick={() => setAdding(true)} className={cn(mainBtn, "flex-1 sm:flex-none")}><Plus aria-hidden /> Add candidate</button>
            </div>
          </div>
          <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] sm:flex-wrap">
            <Chip on={stage === "all"} onClick={() => setStage("all")} n={rows.length}>All</Chip>
            {ONBOARDING_STAGES.map((s) => (
              <Chip key={s} on={stage === s} onClick={() => setStage(s)} n={counts[s]} dot={DOT[STAGE[s].tone]}>{STAGE[s].label}</Chip>
            ))}
          </div>
        </div>

        <RunMessage message={message} onlyErrors />

        {/* The candidates: a list that fits the box, no sideways scrolling */}
        <div className={cn("hidden gap-4 border-b border-line bg-page/50 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted @4xl:grid", COLS)} aria-hidden>
          <span>Candidate</span><span>Joining</span><span>Stage</span><span>Progress</span><span>Manager</span><span className="text-right">Next step</span>
        </div>
        {shown.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><UserPlus className="h-5 w-5" /></span>
            <p className="mt-3 text-[15px] font-semibold text-ink">No candidates match</p>
            <p className="mt-1 text-sm text-muted">Try another stage or search, or add a candidate.</p>
          </div>
        ) : (
          <ul aria-label="Candidates" className="divide-y divide-line">
            {shown.map((r) => {
              const main = r.stage === "SUBMITTED" || r.stage === "READY"
              return (
                <li key={r.id} className={cn("grid grid-cols-2 items-center gap-x-4 gap-y-3 px-4 py-3.5 transition hover:bg-page/40 sm:px-5", COLS)}>
                  <Link href={`/${orgSlug}/onboarding/${r.id}`} className="group col-span-2 flex min-w-0 items-center gap-3 @4xl:col-span-1">
                    <Avatar name={r.name} className="h-10 w-10 text-[13px]" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink group-hover:text-brand">{r.name}</span>
                      <span className="block truncate text-xs text-muted">{[r.designation, r.location].filter(Boolean).join(" · ") || r.email}</span>
                    </span>
                  </Link>
                  <div className="min-w-0 text-[13px]">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted @4xl:hidden">Joining</span>
                    <span className="block text-ink">{r.joiningText}</span>
                    {r.joining && <span className={cn("block text-xs", soon(r.joining) ? "font-medium text-amber-700" : "text-muted")}>{sinceText(r.joining)}</span>}
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted @4xl:hidden">Stage</span>
                    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", CHIP[STAGE[r.stage].tone])}>
                      <span className={cn("h-1.5 w-1.5 rounded-full", DOT[STAGE[r.stage].tone])} aria-hidden />{STAGE[r.stage].label}
                    </span>
                    <span className="mt-1 block text-xs text-muted">{STAGE[r.stage].waiting}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="flex items-center justify-between text-xs text-muted">
                      <span className="tabular-nums font-semibold text-ink">{r.progress}%</span>
                      <span className="inline-flex items-center gap-1 tabular-nums"><FileCheck2 className="h-3.5 w-3.5" aria-hidden />{r.docsVerified}/{r.docsRequired} docs</span>
                    </span>
                    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
                      <span className={cn("block h-full rounded-full", r.progress >= 100 ? "bg-emerald-500" : "bg-brand")} style={{ width: `${r.progress}%` }} />
                    </span>
                  </div>
                  <div className="min-w-0 text-[13px]">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted @4xl:hidden">Manager</span>
                    <span className={cn("block truncate", r.manager ? "text-ink" : "text-muted")}>{r.manager ?? "Not set"}</span>
                  </div>
                  <div className="col-span-2 flex justify-end @4xl:col-span-1">
                    <button type="button" disabled={pending} onClick={() => act(r)} className={cn("inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold disabled:opacity-60", main ? "bg-brand text-white hover:bg-brand-dark" : "border border-line bg-white text-ink hover:border-brand hover:text-brand")}>
                      {r.next.label}{main && <ArrowRight className="h-3.5 w-3.5" aria-hidden />}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <p className="border-t border-line px-5 py-2.5 text-xs text-muted">Showing {shown.length} of {rows.length} candidates</p>
      </div>

      {adding && <AddDrawer orgSlug={orgSlug} managers={managers} onClose={() => setAdding(false)} onSaved={() => router.refresh()} />}
    </div>
  )
}

const COLS = "@4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,0.8fr)_8rem]"
const CHIP: Record<string, string> = { grey: "bg-page text-muted", blue: "bg-brand-tint text-brand", amber: "bg-amber-50 text-amber-900", violet: "bg-violet-50 text-violet-700", green: "bg-emerald-50 text-emerald-800" }
const DOT: Record<string, string> = { grey: "bg-gray-400", blue: "bg-brand", amber: "bg-amber-400", violet: "bg-violet-500", green: "bg-emerald-500" }

function Chip({ on, onClick, n, dot, children }: { on: boolean; onClick: () => void; n: number; dot?: string; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("inline-flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold", on ? "border-ink bg-ink text-white" : "border-line bg-white text-muted hover:text-ink")}>
      {dot && !on && <span className={cn("h-1.5 w-1.5 rounded-full", dot)} aria-hidden />}
      {children}
      <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", on ? "bg-white/20" : "bg-page")}>{n}</span>
    </button>
  )
}

function sinceText(iso: string) {
  const days = Math.round((new Date(iso).getTime() - Date.now()) / DAY)
  if (days === 0) return "Joins today"
  if (days < 0) return `${-days} day${days === -1 ? "" : "s"} ago`
  return `in ${days} day${days === 1 ? "" : "s"}`
}
