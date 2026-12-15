import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { isServiceError } from "@/lib/access"
import { PrintProfile } from "@/components/people/print-profile"
import { loadPrintProfile, recordPrint } from "@/server/profile-print"

type Props = { params: Promise<{ orgSlug: string; id: string }> }

async function load({ params }: Props) {
  const { orgSlug, id } = await params
  try {
    return await loadPrintProfile(orgSlug, id)
  } catch (e) {
    if (isServiceError(e)) throw e
    if (e instanceof Error && e.name === "AuthError") return null
    throw e
  }
}

// The title is also the file name when it is saved as PDF
export async function generateMetadata(props: Props): Promise<Metadata> {
  const p = await load(props)
  return { title: p ? `${p.name} (${p.code}) profile` : "Not found" }
}

export default async function PrintPage(props: Props) {
  const p = await load(props)
  if (!p) notFound()
  await recordPrint(p)
  const { orgSlug, id } = await props.params

  return (
    <div className="max-w-4xl space-y-5 print:max-w-none">
      <Link href={`/${orgSlug}/people/${id}`} className="inline-flex h-9 items-center gap-1.5 text-sm font-medium text-muted hover:text-ink print:hidden">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to profile
      </Link>
      <PrintProfile
        name={p.name}
        code={p.code}
        image={p.image}
        role={p.role}
        company={p.company}
        sections={p.sections}
        footer={`Printed by ${p.printedBy}, ${p.printedAt}. Contains personal data: keep it safe.`}
      />
    </div>
  )
}
