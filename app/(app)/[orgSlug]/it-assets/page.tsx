import { AddAgreement } from "@/components/it-assets/add-entry"
import { ListControls } from "@/components/it-assets/list-controls"
import { AssetHeader, Bar, Figures, MoreRows, Person, Table, Tag } from "@/components/it-assets/parts"
import { requirePageRole } from "@/lib/access"
import { readFilters, showingOptions, type Search } from "@/lib/it-assets"
import { agreementsPage, isHr } from "@/server/it-assets"

export const metadata = { title: "Asset agreements" }

const TONE = { Active: "green", Ended: "grey", Returned: "grey", Lost: "red", Damaged: "amber" } as const
const HEADS = ["Employee", "Agreement term", "Status", "Signed agreement", "Added by", "Last updated", "Extra needs"]

export default async function AgreementsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const filters = readFilters("agreements", sp)
  const { lists, rows, total, figures: f } = await agreementsPage(actor, filters)

  return (
    <div className="space-y-4">
      <AssetHeader orgSlug={orgSlug} page="agreements" />
      <ListControls filters={filters} options={showingOptions("agreements")} lists={lists}>
        {isHr(actor) && <AddAgreement orgSlug={orgSlug} />}
      </ListControls>
      <Figures
        items={[
          { label: "Active agreements", value: f.active, note: "in this view" },
          { label: "Ending in next 90 days", value: f.ending, note: f.ending ? "to renew or return" : "none due" },
          { label: "Signed copy on file", value: `${f.signed} / ${f.active}`, note: f.signed === f.active ? "all uploaded" : `${f.active - f.signed} not uploaded`, alert: f.signed < f.active },
          { label: "Missing agreements", value: f.missing, note: "employees without one", alert: f.missing > 0 },
        ]}
      />
      <Table label="Asset agreements" width="min-w-[1060px]" heads={HEADS} empty={total ? null : "There are no agreements in this view."}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td><Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} /></td>
            <td className="w-56">
              <span className="mb-1.5 flex items-baseline justify-between gap-3 whitespace-nowrap">
                <span className="font-semibold">{r.start ?? "No start date"}</span>
                <span className="text-xs text-muted">{r.end ? `to ${r.end}` : "no return date"}</span>
              </span>
              {r.passed !== null && <Bar percent={r.passed} />}
              {r.left && <span className={`mt-1.5 block text-xs ${r.soon ? "font-semibold text-red-700" : "text-muted"}`}>{r.left}</span>}
            </td>
            <td><Tag tone={TONE[r.state]}>{r.state}</Tag></td>
            <td>
              {r.files.length ? (
                <ul className="space-y-1">
                  {r.files.map((d) => {
                    const pdf = d.contentType === "application/pdf"
                    return (
                      <li key={d.id}>
                        <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="group flex items-center gap-2">
                          <span aria-hidden className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${pdf ? "bg-red-600" : "bg-gray-500"}`}>{pdf ? "PDF" : "FILE"}</span>
                          <span className="max-w-60 truncate font-semibold text-brand group-hover:underline" title={d.name}>{d.name}</span>
                        </a>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <span className="font-semibold text-red-700">Not uploaded</span>
              )}
            </td>
            <td className="text-muted">{r.addedBy}</td>
            <td className="whitespace-nowrap text-muted">
              {r.updated}
              <span className="block text-xs">Added {r.added}</span>
            </td>
            <td className="max-w-56 break-words text-muted">{r.extra || "—"}</td>
          </tr>
        ))}
      </Table>
      <MoreRows path={`/${orgSlug}/it-assets`} sp={sp} shown={rows.length} total={total} />
    </div>
  )
}
