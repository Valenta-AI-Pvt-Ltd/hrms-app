import { CalendarClock, FileCheck2, FileText, FileWarning, Laptop, StickyNote, UserX } from "lucide-react"
import { AddAgreement } from "@/components/it-assets/add-entry"
import { ListControls } from "@/components/it-assets/list-controls"
import { AssetHeader, Bar, MoreRows, Person, Tag } from "@/components/it-assets/parts"
import { TravelFigures } from "@/components/travel/figures"
import { requirePageRole } from "@/lib/access"
import { readFilters, showingOptions, type Search } from "@/lib/it-assets"
import { cn } from "@/lib/utils"
import { agreementsPage, isHr } from "@/server/it-assets"

export const metadata = { title: "Asset agreements" }

const TONE = { Active: "green", Ended: "grey", Returned: "grey", Lost: "red", Damaged: "amber" } as const

export default async function AgreementsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const filters = readFilters("agreements", sp)
  const { lists, rows, total, figures: f } = await agreementsPage(actor, filters)

  return (
    <div className="space-y-4">
      <AssetHeader orgSlug={orgSlug} page="agreements" />
      <ListControls title="Filter asset agreements" filters={filters} options={showingOptions("agreements")} lists={lists}>
        {isHr(actor) && <AddAgreement orgSlug={orgSlug} />}
      </ListControls>
      <TravelFigures
        items={[
          { label: "Active agreements", value: f.active, note: "in this view", icon: FileCheck2, tone: "green" },
          { label: "Ending in next 90 days", value: f.ending, note: f.ending ? "to renew or return" : "none due", icon: CalendarClock, tone: "brand", alert: f.ending > 0 },
          { label: "Signed copy on file", value: `${f.signed} / ${f.active}`, note: f.signed === f.active ? "all uploaded" : `${f.active - f.signed} not uploaded`, icon: FileText, tone: "violet", alert: f.signed < f.active },
          { label: "Missing agreements", value: f.missing, note: "employees without one", icon: UserX, tone: "red", alert: f.missing > 0 },
        ]}
      />
      {total === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><Laptop className="h-5 w-5" /></span>
          <p className="mt-3 text-[15px] font-semibold text-ink">No agreements in this view</p>
          <p className="mt-1 text-sm text-muted">Try another choice under Showing, or reset the filters.</p>
        </div>
      ) : (
        <ul aria-label="Asset agreements" className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="@container overflow-hidden rounded-2xl border border-line bg-white transition hover:shadow-sm">
              <div className="min-w-0">
                <div className="grid gap-4 p-4 sm:p-5 @3xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)] @3xl:items-center @3xl:gap-6">
                  {/* Who and what */}
                  <div className="min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} />
                      <span className="@3xl:hidden"><Tag tone={TONE[r.state]}>{r.state}</Tag></span>
                    </div>
                    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-page px-2.5 py-1 text-xs font-medium text-ink">
                      <Laptop className="h-3.5 w-3.5 flex-shrink-0 text-muted" aria-hidden />
                      <span className="truncate">{r.asset || "Asset not named"}</span>
                    </span>
                  </div>

                  {/* Term */}
                  <div className="min-w-0 rounded-xl bg-page/60 p-3">
                    <p className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Agreement term
                      <span className="hidden normal-case tracking-normal @3xl:inline"><Tag tone={TONE[r.state]}>{r.state}</Tag></span>
                    </p>
                    <p className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                      <span className="font-semibold text-ink">{r.start ?? "No start date"}</span>
                      <span className="text-xs text-muted">{r.end ? `to ${r.end}` : "no return date"}</span>
                    </p>
                    {r.passed !== null && <span className="mt-2 block"><Bar percent={r.passed} /></span>}
                    {r.left && <span className={cn("mt-1.5 block text-xs", r.soon ? "font-semibold text-amber-800" : "text-muted")}>{r.left}</span>}
                  </div>

                  {/* Signed copy */}
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Signed agreement</p>
                    {r.files.length ? (
                      <ul className="mt-1.5 space-y-1.5">
                        {r.files.map((d) => {
                          const pdf = d.contentType === "application/pdf"
                          return (
                            <li key={d.id}>
                              <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="group flex min-w-0 items-center gap-2 rounded-xl border border-line px-2.5 py-2 hover:border-brand">
                                <span aria-hidden className={cn("flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold text-white", pdf ? "bg-red-600" : "bg-gray-500")}>{pdf ? "PDF" : "FILE"}</span>
                                <span className="min-w-0 truncate text-sm font-semibold text-brand group-hover:underline" title={d.name}>{d.name}</span>
                              </a>
                            </li>
                          )
                        })}
                      </ul>
                    ) : (
                      <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
                        <FileWarning className="h-4 w-4" aria-hidden /> Not uploaded
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-line bg-page/40 px-4 py-2.5 text-xs text-muted sm:px-5">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <StickyNote className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
                    <span className="truncate" title={r.extra || undefined}>{r.extra ? <>Extra needs: <span className="text-ink">{r.extra}</span></> : "No extra needs"}</span>
                  </span>
                  <span>Added by <b className="font-semibold text-ink">{r.addedBy}</b> · {r.added}{r.updated !== r.added && <> · updated {r.updated}</>}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <MoreRows path={`/${orgSlug}/it-assets`} sp={sp} shown={rows.length} total={total} />
    </div>
  )
}
