import { BarChart2 } from "lucide-react"
import { ComingSoon } from "@/components/ui/coming-soon"
import { requirePageRole } from "@/lib/access"

export const metadata = { title: "Analytics" }

export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"])
  return <ComingSoon orgSlug={orgSlug} title="Analytics" group="Intelligence" icon={BarChart2} about="Reports and insights about your workforce will live here." />
}
