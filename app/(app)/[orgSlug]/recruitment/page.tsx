import { UserPlus } from "lucide-react"
import { ComingSoon } from "@/components/ui/coming-soon"
import { requirePageRole } from "@/lib/access"

export const metadata = { title: "Recruitment" }

export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  return <ComingSoon orgSlug={orgSlug} title="Recruitment" group="People" icon={UserPlus} about="Job openings and hiring will live here." />
}
