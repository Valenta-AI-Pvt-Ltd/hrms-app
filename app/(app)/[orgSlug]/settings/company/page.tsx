import Link from "next/link"
import { notFound } from "next/navigation"
import { requirePageRole } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { CompanyForm } from "@/components/settings/company-form"

export const metadata = { title: "Company" }

export default async function CompanyPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])

  const org = await unscopedPrisma.organization.findUnique({
    where: { id: actor.orgId },
    select: { name: true, slug: true, domain: true, country: true, currency: true, timezone: true },
  })
  if (!org) notFound()
  const settings = await getOrgSettings(actor.orgId)

  // The list of time zones the server knows. Older runtimes may not have it, so fall back to none.
  const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf
  const timeZones = supported ? supported("timeZone") : []

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center gap-3">
        <Link href={`/${orgSlug}/settings`} className="text-sm text-gray-500 hover:text-ink">
          ← Settings
        </Link>
        <span className="text-gray-300">/</span>
        <span className="text-sm font-medium">Company</span>
      </div>
      <CompanyForm
        orgSlug={orgSlug}
        slug={org.slug}
        timeZones={timeZones}
        initial={{
          name: org.name,
          domain: org.domain ?? "",
          country: org.country,
          currency: org.currency,
          timezone: org.timezone,
          dateFormat: settings.dateFormat,
        }}
      />
    </div>
  )
}