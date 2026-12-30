import { CalendarRange } from "lucide-react"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole } from "@/lib/access"
import { LeavePolicy } from "@/components/settings/leave-policy"
import { leavePolicyRows } from "@/server/leave-policy"

export const metadata = { title: "Leave policy" }

export default async function LeavePolicyPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ done?: string; code?: string }> }) {
  const { orgSlug } = await params
  const { done, code } = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const { year, rows } = await leavePolicyRows(actor)
  // After adding or saving on its own page. Only known words and a real type make a message.
  const type = rows.find((r) => typeof code === "string" && r.code === code)
  const saved = !type ? null : done === "added" ? `${type.name} added. Balances are created as people next use leave.` : done === "saved" ? `${type.name} saved.` : null

  return (
    <>
      <SettingsHeader
        icon={CalendarRange}
        title="Leave policy"
        description={`The leave types people can request, how many days each gives per calendar year, and what carries into the next year. Balances are counted per calendar year (${year} now).`}
      />
      <LeavePolicy orgSlug={orgSlug} year={year} types={rows} saved={saved} />
    </>
  )
}
