import Link from "next/link"
import { AddReview } from "@/components/it-assets/add-review"
import { ListControls } from "@/components/it-assets/list-controls"
import { AssetHeader, Bar, Figures, linkWith, MoreRows, Person, Table, Tag } from "@/components/it-assets/parts"
import { requirePageRole } from "@/lib/access"
import { issueLevel, longInactive, readFilters, showingOptions, type Search } from "@/lib/it-assets"
import { cn } from "@/lib/utils"
import { isHr, securityPage, todayOf } from "@/server/it-assets"

export const metadata = { title: "Security hygiene" }

const TONE = { low: "grey", medium: "amber", high: "red" } as const
const HEADS = ["Employee", "Items checked", "Issues found", "Security score", "Days since login", "Action taken"]

export default async function SecurityPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const filters = readFilters("security", sp)
  const [{ lists, reviews, runBy, rows, total, figures: f }, today] = await Promise.all([securityPage(actor, filters), todayOf(actor.orgId)])
  const path = `/${orgSlug}/it-assets/security-hygiene`

  return (
    <div className="space-y-4">
      <AssetHeader orgSlug={orgSlug} page="security" />
      <ListControls filters={filters} options={showingOptions("security")} lists={lists}>
        {isHr(actor) && <AddReview orgSlug={orgSlug} today={today} />}
      </ListControls>
      <Figures
        items={[
          { label: "People reviewed", value: f.people, note: "this review" },
          { label: "Issues found", value: f.issues, note: "across all" },
          { label: "Average score", value: f.average ?? "—", note: "out of 100" },
          { label: "Inactive 30+ days", value: f.inactive, note: f.inactive ? "logins to check" : "none", alert: f.inactive > 0 },
        ]}
      />
      {reviews.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span id="review-dates" className="font-semibold text-ink">Review</span>
          <nav aria-labelledby="review-dates">
            <ul className="flex flex-wrap gap-2">
              {reviews.map((r) => (
                <li key={r.date}>
                  <Link
                    scroll={false}
                    href={linkWith(path, sp, { review: r.date, show: "" })}
                    aria-current={r.on ? "true" : undefined}
                    className={cn("block rounded-full border px-3.5 py-2", r.on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-brand/50")}
                  >
                    {r.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <span className="text-muted">Run by {runBy}</span>
        </div>
      )}
      <Table label="Security review" width="min-w-[940px]" heads={HEADS} empty={total ? null : "There are no security reviews in this view."}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td><Person orgSlug={orgSlug} person={r.person} line={r.person.email} /></td>
            <td className="tabular-nums text-muted">{r.itemsChecked}</td>
            <td><Tag tone={TONE[issueLevel(r.issuesFound)]}>{r.issuesFound}</Tag></td>
            <td>
              <span className="flex items-center gap-3">
                <span className="w-8 font-semibold tabular-nums">{r.score}</span>
                <span className="w-40"><Bar percent={r.score} /></span>
              </span>
            </td>
            <td className={cn("whitespace-nowrap font-semibold tabular-nums", longInactive(r.daysSinceLogin) && "text-red-700")}>
              {r.daysSinceLogin === null ? "Not known" : `${r.daysSinceLogin} ${r.daysSinceLogin === 1 ? "day" : "days"}`}
            </td>
            <td><Tag tone={r.actionDone ? "green" : "amber"}>{r.actionDone ? "Done" : "Pending"}</Tag></td>
          </tr>
        ))}
      </Table>
      <MoreRows path={path} sp={sp} shown={rows.length} total={total} />
    </div>
  )
}
