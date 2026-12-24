import { CalendarCheck, CircleCheck, CircleDashed, Clock3, Gauge, ListChecks, ShieldAlert, ShieldCheck, UserCheck, UserRoundX } from "lucide-react"
import { AddReview } from "@/components/it-assets/add-review"
import { ListControls } from "@/components/it-assets/list-controls"
import { AssetHeader, MoreRows, Person } from "@/components/it-assets/parts"
import { TravelFigures } from "@/components/travel/figures"
import { requirePageRole } from "@/lib/access"
import { issueLevel, longInactive, readFilters, showingOptions, type Search } from "@/lib/it-assets"
import { cn } from "@/lib/utils"
import { isHr, securityPage, todayOf } from "@/server/it-assets"

export const metadata = { title: "Security hygiene" }


export default async function SecurityPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const filters = readFilters("security", sp)
  const [{ lists, rows, total, figures: f }, today] = await Promise.all([securityPage(actor, filters), todayOf(actor.orgId)])
  const path = `/${orgSlug}/it-assets/security-hygiene`

  return (
    <div className="space-y-4">
      <AssetHeader orgSlug={orgSlug} page="security" />
      <ListControls title="Filter security reviews" filters={filters} options={showingOptions("security")} lists={lists}>
        {isHr(actor) && <AddReview orgSlug={orgSlug} today={today} />}
      </ListControls>
      <TravelFigures
        items={[
          { label: "People reviewed", value: f.people, note: "newest review of each", icon: UserCheck, tone: "brand" },
          { label: "Issues found", value: f.issues, note: "in the newest results", icon: ShieldAlert, tone: "red" },
          { label: "Average score", value: f.average ?? "—", note: "out of 100", icon: Gauge, tone: "green" },
          { label: "Inactive 30+ days", value: f.inactive, note: f.inactive ? "logins to check" : "none", icon: UserRoundX, tone: "amber", alert: f.inactive > 0 },
        ]}
      />
      {total === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><ShieldCheck className="h-5 w-5" /></span>
          <p className="mt-3 text-[15px] font-semibold text-ink">No security reviews in this view</p>
          <p className="mt-1 text-sm text-muted">Try another choice under Showing, or reset the filters.</p>
        </div>
      ) : (
        <ul aria-label="Security review" className="space-y-3">
          {rows.map((r) => {
            const level = issueLevel(r.issuesFound)
            const idle = longInactive(r.daysSinceLogin)
            return (
              <li key={r.id} className="@container overflow-hidden rounded-2xl border border-line bg-white transition hover:shadow-sm">
                <div className="grid gap-4 p-4 sm:p-5 @3xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.6fr)] @3xl:items-center @3xl:gap-6">
                  <div className="flex min-w-0 items-center justify-between gap-3">
                    <Person orgSlug={orgSlug} person={r.person} line={r.person.email} />
                    <span className="@3xl:hidden"><Score value={r.score} /></span>
                  </div>
                  <span className="hidden @3xl:block"><Score value={r.score} /></span>
                  <dl className="grid grid-cols-2 gap-2.5 @lg:grid-cols-4">
                    <Fact icon={ListChecks} label="Checked"><span className="tabular-nums">{r.itemsChecked}</span></Fact>
                    <Fact icon={ShieldAlert} label="Issues" tone={level === "high" ? "text-red-700" : level === "medium" ? "text-amber-800" : undefined}>
                      <span className="tabular-nums">{r.issuesFound}</span> <span className="text-xs font-medium">· {level} risk</span>
                    </Fact>
                    <Fact icon={Clock3} label="Last login" tone={idle ? "text-red-700" : undefined}>
                      {r.daysSinceLogin === null ? "Not known" : `${r.daysSinceLogin} ${r.daysSinceLogin === 1 ? "day" : "days"} ago`}
                    </Fact>
                    <Fact icon={r.actionDone ? CircleCheck : CircleDashed} label="Action" tone={r.actionDone ? "text-emerald-700" : "text-amber-800"}>{r.actionDone ? "Done" : "Pending"}</Fact>
                  </dl>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line bg-page/40 px-4 py-2.5 text-xs text-muted sm:px-5">
                  <span className="flex items-center gap-1.5"><CalendarCheck className="h-3.5 w-3.5" aria-hidden /> Reviewed on <b className="font-semibold text-ink">{r.reviewOn}</b></span>
                  <span>by <b className="font-semibold text-ink">{r.reviewBy}</b></span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <MoreRows path={path} sp={sp} shown={rows.length} total={total} />
    </div>
  )
}

/** The score out of 100 as a ring; green from 80, blue from 60, amber below. */
function Score({ value }: { value: number }) {
  const p = Math.max(0, Math.min(100, value))
  const tone = p >= 80 ? "stroke-emerald-500" : p >= 60 ? "stroke-brand" : "stroke-amber-500"
  return (
    <span className="flex items-center gap-3">
      <span className="relative h-14 w-14 flex-shrink-0" aria-hidden>
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" className="stroke-page" />
          {p > 0 && <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" strokeLinecap="round" pathLength={100} strokeDasharray="100" strokeDashoffset={100 - p} className={tone} />}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[15px] font-bold tabular-nums text-ink">{p}</span>
      </span>
      <span className="text-xs leading-tight text-muted">Security<br />score <span className="sr-only">{p} out of 100</span></span>
    </span>
  )
}

function Fact({ icon: Icon, label, tone, children }: { icon: React.ComponentType<{ className?: string }>; label: string; tone?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl bg-page/60 px-3 py-2.5">
      <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</dt>
      <dd className={cn("mt-1 text-sm font-semibold", tone ?? "text-ink")}>{children}</dd>
    </div>
  )
}
