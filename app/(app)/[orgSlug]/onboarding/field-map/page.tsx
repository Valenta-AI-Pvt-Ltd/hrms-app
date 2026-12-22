import { notFound } from "next/navigation"
import { OnboardingTabs } from "@/components/onboarding/tabs"
import { Tag } from "@/components/it-assets/parts"
import { requireActor } from "@/lib/access"
import { FIELD_MAP, type FieldMapRow } from "@/lib/joiners"
import { isHr } from "@/server/joiners"

export const metadata = { title: "Onboarding · Field map" }

const TONE: Record<FieldMapRow["change"], "grey" | "blue" | "violet" | "green"> = { Same: "grey", Improved: "blue", Moved: "violet", New: "green" }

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

  return (
    <div className="space-y-5">
      <OnboardingTabs orgSlug={orgSlug} page="field-map" />
      <p className="text-sm text-muted">Where each field from the old Zoho form lives now, who fills it, and what changed.</p>
      {sections.map((section) => (
        <div key={section} className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full min-w-[48rem] text-left text-sm text-ink">
            <caption className="border-b border-line px-4 py-3 text-left text-sm font-semibold text-ink">{section}</caption>
            <thead className="bg-page/70">
              <tr>{["Field", "Where it lives now", "Filled by", "Change"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted first:pl-4">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {FIELD_MAP.filter((r) => r.section === section).map((r) => (
                <tr key={r.field}>
                  <td className="px-3 py-2.5 pl-4 font-medium text-ink">{r.field}{r.required && <span className="ml-1 text-red-600" title="Required">*</span>}</td>
                  <td className="px-3 py-2.5 text-muted">{r.where}{r.note && <span className="block text-xs text-gray-400">{r.note}</span>}</td>
                  <td className="px-3 py-2.5 text-muted">{r.filledBy}</td>
                  <td className="px-3 py-2.5"><Tag tone={TONE[r.change]}>{r.change}</Tag></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}
