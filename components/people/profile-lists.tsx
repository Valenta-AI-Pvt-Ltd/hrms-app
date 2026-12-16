import { getDisplay } from "@/lib/preferences"
import { PROFILE_LISTS, type ListName } from "@/lib/profile-fields"

/** Previous jobs, education or dependents, one entry under the other. */
export async function ProfileList({ name, rows }: { name: ListName; rows: ({ id: string } & Record<string, string>)[] }) {
  const show = await getDisplay()
  const span = (from: string, to: string) => (from || to ? `${from ? show.day(from) : "?"} – ${to ? show.day(to) : "Present"}` : "")
  if (!rows.length) return <p className="text-sm text-muted">Nothing added yet.</p>
  return (
    <ul className="-my-3 divide-y divide-line">
      {rows.map((r) => {
        const [title, line, when, notes] =
          name === "workExperience"
            ? [r.jobTitle || r.companyName, r.jobTitle ? r.companyName : "", span(r.fromDate, r.toDate), r.description]
            : name === "education"
              ? [r.school, [r.degree, r.fieldOfStudy].filter(Boolean).join(", "), r.completionDate && `Completed ${show.day(r.completionDate)}`, r.notes]
              : [r.name, r.relationship, r.dateOfBirth && `Born ${show.day(r.dateOfBirth)}`, ""]
        const last = name === "workExperience" ? "relevance" : name === "education" ? "interests" : null
        return (
          <li key={r.id} className="break-words py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="text-[15px] font-semibold text-ink">{title}</p>
              {when && <p className="text-xs text-muted">{when}</p>}
            </div>
            {line && <p className="text-sm text-muted">{line}</p>}
            {notes && <p className="mt-1.5 whitespace-pre-line text-sm text-ink">{notes}</p>}
            {last && r[last] && (
              <p className="mt-1 text-sm text-muted">
                {PROFILE_LISTS[name].fields.find((f) => f.key === last)?.label}: {r[last]}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
