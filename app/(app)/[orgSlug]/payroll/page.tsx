import { redirect } from "next/navigation"
import { requirePageRole } from "@/lib/access"

/** The overview of the month comes with the payroll runs. Until then, payroll starts with the salaries. */
export default async function PayrollPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  redirect(`/${orgSlug}/payroll/salaries`)
}
