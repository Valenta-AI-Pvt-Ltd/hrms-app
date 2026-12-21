import { notFound } from "next/navigation"
import { OnboardingTabs } from "@/components/onboarding/tabs"
import { Tag } from "@/components/it-assets/parts"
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
      <p className="text-sm text-muted">What the candidate fills in on the private link — nine steps, saved as they go. This is a reference; candidates fill it from their own device.</p>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-line bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-ink">The nine steps</h2>
          <ol className="space-y-2.5">
            {STEPS.map((s, i) => (
              <li key={s.key} className="flex gap-3">
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-page text-xs font-semibold text-ink">{i + 1}</span>
                <span><span className="block text-sm font-semibold text-ink">{s.label}</span><span className="block text-xs text-muted">{WHAT[s.key]}</span></span>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-2xl border border-line bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-ink">Documents collected (11)</h2>
          <div className="space-y-4">
            {docsByCat.map((cat) => (
              <div key={cat}>
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{cat}</h3>
                <ul className="space-y-1.5">
                  {DOC_SLOTS.filter((d) => d.category === cat).map((d) => (
                    <li key={d.slot} className="flex items-center justify-between gap-2 text-sm text-ink">
                      <span>{d.label}</span>
                      <span className="flex gap-1.5">
                        {d.optional && <Tag tone="grey">Optional</Tag>}
                        {d.skipIfFresher && <Tag tone="blue">Skipped for freshers</Tag>}
                        {d.hrManagerOnly && <Tag tone="violet">HR manager only</Tag>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
