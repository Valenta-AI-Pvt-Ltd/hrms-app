import { GraduationCap } from "lucide-react"
import { ComingSoon } from "@/components/ui/coming-soon"
import { requirePageRole } from "@/lib/access"

export const metadata = { title: "Learning" }

export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  return <ComingSoon orgSlug={orgSlug} title="Learning" group="Culture" icon={GraduationCap} about="Courses and learning for your growth will live here." />
}
