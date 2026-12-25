import { notFound } from "next/navigation"
import { OnboardingTabs } from "@/components/onboarding/tabs"
import { Briefcase, ChevronRight, FileText, GraduationCap, IdCard, Info, MapPin, Shuffle, Sparkles, UserRound, Users, Wallet } from "lucide-react"
import { requireActor } from "@/lib/access"
import { FIELD_MAP, type FieldMapRow } from "@/lib/joiners"
import { isHr } from "@/server/joiners"

export const metadata = { title: "Onboarding · Field map" }

export default async function FieldMapPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  if (!isHr(actor)) notFound()

  const sections = [...new Set(FIELD_MAP.map((r) => r.section))]
  const count = (rows: FieldMapRow[], c: Change) => rows.filter((r) => r.change === c).length

  return (
    <div className="space-y-5">
      <OnboardingTabs orgSlug={orgSlug} page="field-map" />

      {/* What this page is, and the changes in numbers */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 lg:flex-row lg:items-center">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Shuffle className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">From the old Zoho form to now</p>
          <p className="text-[13px] text-muted">Where each of the {FIELD_MAP.length} fields lives now, who fills it, and what changed</p>
        </div>
        <ul className="flex flex-wrap gap-1.5" aria-label="Changes">
          {CHANGES.map((c) => (
            <li key={c} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${LOOK[c].chip}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${LOOK[c].dot}`} aria-hidden />{c}<span className="tabular-nums opacity-70">{count(FIELD_MAP, c)}</span>
            </li>
          ))}
        </ul>
      </div>

      {sections.map((section) => {
        const rows = FIELD_MAP.filter((r) => r.section === section)
        const Icon = SECTION_ICON[section] ?? FileText
        const changed = rows.length - count(rows, "Same")
        return (
          <section key={section} aria-label={section} className="@container overflow-hidden rounded-2xl border border-line bg-white">
            <div className="flex flex-wrap items-center gap-2.5 border-b border-line px-4 py-3.5 sm:px-5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Icon className="h-4 w-4" /></span>
              <h2 className="text-[15px] font-semibold text-ink">{section}</h2>
              <span className="rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold tabular-nums text-muted">{rows.length} fields</span>
              <span className="ml-auto text-xs text-muted">{changed === 0 ? "Nothing changed" : `${changed} changed`}</span>
            </div>
            <div className={`hidden gap-4 border-b border-line bg-page/50 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted @3xl:grid ${COLS}`} aria-hidden>
              <span>Field</span><span>Where it lives now</span><span>Filled by</span><span>Change</span>
            </div>
            <ul className="divide-y divide-line">
              {rows.map((r) => (
                <li key={r.field} className={`grid gap-2 px-4 py-3 text-sm sm:px-5 @3xl:items-center @3xl:gap-4 ${COLS}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{r.field}{r.required && <span className="ml-1 text-red-600" title="Required">*</span>}</span>
                    <span className="@3xl:hidden"><ChangeChip c={r.change} /></span>
                  </div>
                  <div className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-ink">
                      {r.where.split(" · ").map((part, i) => (
                        <span key={i} className="inline-flex items-center gap-1.5">
                          {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-muted" aria-label="then" />}
                          <span className={i === 0 ? "font-medium" : "text-muted"}>{part}</span>
                        </span>
                      ))}
                    </span>
                    {r.note && <span className="mt-0.5 flex items-center gap-1 text-xs text-muted"><Info className="h-3 w-3" aria-hidden />{r.note}</span>}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {r.filledBy.split(/,\s*/).map((who) => (
                      <span key={who} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-ink">
                        {/hr/i.test(who) ? <Briefcase className="h-3 w-3 text-muted" aria-hidden /> : <UserRound className="h-3 w-3 text-muted" aria-hidden />}
                        {who.charAt(0).toUpperCase() + who.slice(1)}
                      </span>
                    ))}
                  </div>
                  <div className="hidden @3xl:block"><ChangeChip c={r.change} /></div>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

type Change = FieldMapRow["change"]
const CHANGES: Change[] = ["Same", "Improved", "Moved", "New"]
const LOOK: Record<Change, { chip: string; dot: string }> = {
  Same: { chip: "bg-page text-muted", dot: "bg-gray-400" },
  Improved: { chip: "bg-brand-tint text-brand", dot: "bg-brand" },
  Moved: { chip: "bg-violet-50 text-violet-700", dot: "bg-violet-500" },
  New: { chip: "bg-emerald-50 text-emerald-800", dot: "bg-emerald-500" },
}
const COLS = "@3xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,0.9fr)_6rem]"
const SECTION_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  "Candidate details": UserRound, "Address details": MapPin, Education: GraduationCap, Experience: Briefcase, Documents: IdCard,
  "Onboarding documents": FileText, "Latest company payslip": Wallet, Dependent: Users, "New fields": Sparkles,
}

function ChangeChip({ c }: { c: Change }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${LOOK[c].chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${LOOK[c].dot}`} aria-hidden />{c}
    </span>
  )
}
