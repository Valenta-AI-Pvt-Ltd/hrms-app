import { redirect } from "next/navigation"
import { requireActor } from "@/lib/access"

/** Payroll and My pay took the place of this page. Old links still work. */
export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params, { role } = await requireActor(orgSlug)
  redirect(`/${orgSlug}/${["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"].includes(role) ? "payroll" : "my-pay"}`)
}
