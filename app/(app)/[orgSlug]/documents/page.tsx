import { notFound } from "next/navigation"
import { Library } from "@/components/files/library"
import { requireActor } from "@/lib/access"
import { FILE_SCOPES, type FileScope } from "@/lib/files"
import { library } from "@/server/files"

export const metadata = { title: "Documents" }

export default async function DocumentsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ scope?: string }> }) {
  const { orgSlug } = await params
  const { scope: rawScope } = await searchParams
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  const scope: FileScope = (FILE_SCOPES as readonly string[]).includes(rawScope ?? "") ? (rawScope as FileScope) : "ORG"
  const data = await library(actor, scope)

  return <Library orgSlug={orgSlug} scope={scope} data={data} role={actor.role} />
}
