import { notFound } from "next/navigation"
import { OnboardingTabs } from "@/components/onboarding/tabs"
import { Briefcase, CheckCircle2, Eye, FileSignature, FileText, FolderOpen, GraduationCap, IdCard, ListOrdered, Lock, MapPin, Save, UserRound, Users, Wallet } from "lucide-react"
import { requireActor } from "@/lib/access"
import { DOC_SLOTS, STEPS } from "@/lib/joiners"
import { isHr } from "@/server/joiners"

export const metadata = { title: "Onboarding · Candidate form" }

const WHAT: Record<string, string> = {
  about: "Date of birth, father's name, gender, blood group, marital status, emergency contact and a short about-you.",
  address: "Current address, and permanent address (or “same as current”).",
  joining: "Resume, signed offer letter and relieving / experience letter.",
  education: "Schools and degrees, field of study, year, and interests.",
  experience: "Past jobs with dates, or “I’m a fresher” to skip. Skill tags.",
  id: "National ID, Tax ID, photo and passport details.",
  payslips: "Last three payslips (freshers skip this). Seen only by the HR manager.",
  dependents: "Family members, or “I have no dependents” to skip.",
  review: "A final check and a declaration before submitting.",
}

export default async function FormRefPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  if (!isHr(actor)) notFound()

  const docsByCat = [...new Set(DOC_SLOTS.map((d) => d.category))]

  return (
    <div className="space-y-5">
      <OnboardingTabs orgSlug={orgSlug} page="form" />

      {/* What this page is */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:flex-row sm:items-center">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Eye className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">What the candidate fills in</p>
          <p className="text-[13px] text-muted">A reference of the private link. Candidates fill it from their own device.</p>
        </div>
        <ul className="flex flex-wrap gap-1.5 text-xs font-semibold">
          <li className="inline-flex items-center gap-1.5 rounded-full bg-page px-2.5 py-1 text-ink"><ListOrdered className="h-3.5 w-3.5 text-muted" aria-hidden />{STEPS.length} steps</li>
          <li className="inline-flex items-center gap-1.5 rounded-full bg-page px-2.5 py-1 text-ink"><FileText className="h-3.5 w-3.5 text-muted" aria-hidden />{DOC_SLOTS.length} documents</li>
          <li className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800"><Save className="h-3.5 w-3.5" aria-hidden />Saved as they go</li>
        </ul>
      </div>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <section aria-labelledby="steps-title" className="overflow-hidden rounded-2xl border border-line bg-white">
          <Head id="steps-title" icon={ListOrdered} title="The steps" count={STEPS.length} />
          <ol className="p-4 sm:p-5">
            {STEPS.map((s, i) => {
              const Icon = STEP_ICON[s.key] ?? FileText
              const last = i === STEPS.length - 1
              return (
                <li key={s.key} className="relative flex gap-3.5 pb-4 last:pb-0">
                  {!last && <span className="absolute left-[1.1rem] top-10 bottom-0 w-px bg-line" aria-hidden />}
                  <span className={`relative flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${last ? "bg-emerald-50 text-emerald-700" : "bg-brand-tint text-brand"}`} aria-hidden>
                    <Icon className="h-4 w-4" />
                    <span className="absolute -right-1.5 -top-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-ink text-[10px] font-bold text-white">{i + 1}</span>
                  </span>
                  <span className="min-w-0 pt-0.5">
                    <span className="block text-sm font-semibold text-ink">{s.label}</span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-muted">{WHAT[s.key]}</span>
                  </span>
                </li>
              )
            })}
          </ol>
        </section>

        <section aria-labelledby="docs-title" className="overflow-hidden rounded-2xl border border-line bg-white">
          <Head id="docs-title" icon={FolderOpen} title="Documents collected" count={DOC_SLOTS.length} />
          <div className="space-y-4 p-4 sm:p-5">
            {docsByCat.map((cat) => {
              const docs = DOC_SLOTS.filter((d) => d.category === cat)
              return (
                <div key={cat}>
                  <h3 className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-muted">{cat}<span className="tabular-nums">{docs.length}</span></h3>
                  <ul className="space-y-1.5">
                    {docs.map((d) => (
                      <li key={d.slot} className="flex flex-wrap items-center gap-2.5 rounded-xl border border-line px-3 py-2.5">
                        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-page text-muted" aria-hidden><FileText className="h-4 w-4" /></span>
                        <span className="min-w-0 flex-1 text-sm font-medium text-ink">{d.label}</span>
                        <span className="flex flex-wrap gap-1.5">
                          {!d.optional && !d.skipIfFresher && <Badge cls="bg-emerald-50 text-emerald-800">Required</Badge>}
                          {d.optional && <Badge cls="bg-page text-muted">Optional</Badge>}
                          {d.skipIfFresher && <Badge cls="bg-brand-tint text-brand">Skipped for freshers</Badge>}
                          {d.hrManagerOnly && <Badge cls="bg-violet-50 text-violet-700"><Lock className="h-3 w-3" aria-hidden />HR manager only</Badge>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}

const STEP_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  about: UserRound, address: MapPin, joining: FileSignature, education: GraduationCap, experience: Briefcase,
  id: IdCard, payslips: Wallet, dependents: Users, review: CheckCircle2,
}

function Head({ id, icon: Icon, title, count }: { id: string; icon: React.ComponentType<{ className?: string }>; title: string; count: number }) {
  return (
    <div className="flex items-center gap-2.5 border-b border-line px-4 py-3.5 sm:px-5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Icon className="h-4 w-4" /></span>
      <h2 id={id} className="text-[15px] font-semibold text-ink">{title}</h2>
      <span className="rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold tabular-nums text-muted">{count}</span>
    </div>
  )
}

function Badge({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{children}</span>
}
