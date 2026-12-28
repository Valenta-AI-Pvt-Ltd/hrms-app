import { getDisplay } from "@/lib/preferences"
import { PROFILE_LISTS, type ListName } from "@/lib/profile-fields"
import { readRoles } from "@/lib/work-roles"

/** Previous jobs, education or dependents, one entry under the other. */
export async function ProfileList({ name, rows }: { name: ListName; rows: ({ id: string } & Record<string, string>)[] }) {
  const show = await getDisplay()
  const span = (from: string | null, to: string | null) => (from || to ? `${from ? show.day(from) : "?"} – ${to ? show.day(to) : "Present"}` : "")
  if (!rows.length) return <p className="text-sm text-muted">Nothing added yet.</p>
  return (
    <ul className="-my-3 divide-y divide-line">
      {rows.map((r) => {
        const roles = name === "workExperience" ? readRoles(r.roles) : []
        // With roles the company is the heading and each role follows; older entries show one job
        const [title, line, when, notes] =
          name === "workExperience"
            ? roles.length
              ? [r.companyName, roles.length > 1 ? `${roles.length} roles` : "", span(r.fromDate, r.toDate), ""]
              : [r.jobTitle || r.companyName, r.jobTitle ? r.companyName : "", span(r.fromDate, r.toDate), r.description]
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
            {roles.length > 0 && (
              // Latest role on top, like a CV, with a line joining them to show the progression
              <ol className="mt-2 space-y-3 border-l-2 border-brand/20 pl-4" aria-label={`Roles at ${r.companyName}`}>
                {[...roles].reverse().map((role, i) => (
                  <li key={i} className="relative">
                    <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand" aria-hidden />
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <p className="text-sm font-semibold text-ink">{role.jobTitle}</p>
                      {(role.fromDate || role.toDate) && <p className="text-xs text-muted">{span(role.fromDate, role.toDate)}</p>}
                    </div>
                    {role.description && <p className="mt-0.5 whitespace-pre-line text-sm text-ink">{role.description}</p>}
                  </li>
                ))}
              </ol>
            )}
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
