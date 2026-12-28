import { DollarSign } from "lucide-react"
import { ComingSoon } from "@/components/ui/coming-soon"
import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import { requirePageRole } from "@/lib/access"

export const metadata = { title: "Compensation" }

export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
    await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"])
  const session = await auth()
  if (!session?.user) redirect("/login")
  return <ComingSoon orgSlug={orgSlug} title="Compensation" group="Performance" icon={DollarSign} about="Pay and compensation planning will live here." />
}
