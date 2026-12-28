import { AlertTriangle, Headphones, Laptop, PackageOpen } from "lucide-react"
import { LogTakeHome } from "@/components/it-assets/add-entry"
import { ListControls } from "@/components/it-assets/list-controls"
import { AssetHeader, MoreRows, Person, Table, Tag } from "@/components/it-assets/parts"
import { TravelFigures } from "@/components/travel/figures"
import { requirePageRole } from "@/lib/access"
import { readFilters, showingOptions, type Search } from "@/lib/it-assets"
import { unscopedPrisma } from "@/lib/prisma"
import { isHr, takeHomePage, todayOf } from "@/server/it-assets"

export const metadata = { title: "Take-home passes" }

const TONE = { Laptop: "blue", Headphones: "violet", Headset: "violet", Mouse: "green", Keyboard: "green", Monitor: "amber", UPS: "amber", Other: "grey" } as const
const HEADS = ["Asset", "Employee", "Taken home on", "Purpose", "Raised by", "Logged"]

export default async function TakeHomePage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const filters = readFilters("takeHome", sp)
  const [{ lists, rows, total, figures: f }, me, today] = await Promise.all([
    takeHomePage(actor, filters),
    actor.employeeId ? unscopedPrisma.employee.findUnique({ where: { id: actor.employeeId }, select: { id: true, firstName: true, lastName: true } }) : null,
    todayOf(actor.orgId),
  ])

  return (
    <div className="space-y-4">
      <AssetHeader orgSlug={orgSlug} page="takeHome" />
      <ListControls open title="Filter take-home passes" filters={filters} options={showingOptions("takeHome")} lists={lists}>
        <LogTakeHome orgSlug={orgSlug} me={me && { id: me.id, name: `${me.firstName} ${me.lastName}`.trim() }} isHr={isHr(actor)} today={today} />
      </ListControls>
      <TravelFigures
        items={[
          { label: "Take-home records", value: f.total, note: "in this view", icon: PackageOpen, tone: "brand" },
          { label: "Laptops out", value: f.laptops, note: "requests", icon: Laptop, tone: "violet" },
          { label: "Headphones and headsets out", value: f.headphones, note: "requests", icon: Headphones, tone: "green" },
          { label: "Missing issue date", value: f.noDate, note: f.noDate ? "needs fixing" : "none", icon: AlertTriangle, tone: "amber", alert: f.noDate > 0 },
        ]}
      />
      <Table label="Take-home passes" width="min-w-[940px]" heads={HEADS} empty={total ? null : "There are no take-home passes in this view."}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td><Tag tone={TONE[r.kind]}>{r.kind === "Other" ? r.asset || "Other" : r.kind}</Tag></td>
            <td><Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} /></td>
            <td className="whitespace-nowrap font-semibold">
              {r.on ?? <span className="text-red-700">Date missing</span>}
              {r.waiting && <span className="block text-xs font-normal text-amber-800">Waiting for HR</span>}
            </td>
            <td className="max-w-md break-words text-muted">{r.purpose || "—"}</td>
            <td className="text-muted">{r.raisedBy}</td>
            <td className="whitespace-nowrap text-xs text-muted">{r.logged}</td>
          </tr>
        ))}
      </Table>
      <MoreRows path={`/${orgSlug}/it-assets/take-home`} sp={sp} shown={rows.length} total={total} />
    </div>
  )
}
