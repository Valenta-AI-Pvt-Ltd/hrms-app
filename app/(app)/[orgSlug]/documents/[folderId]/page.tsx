import { notFound } from "next/navigation"
import { FolderDetail } from "@/components/files/folder-detail"
import { requireActor } from "@/lib/access"
import { folderView } from "@/server/files"

export const metadata = { title: "Documents" }

export default async function FolderPage({ params }: { params: Promise<{ orgSlug: string; folderId: string }> }) {
  const { orgSlug, folderId } = await params
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  let data
  try {
    data = await folderView(actor, folderId)
  } catch {
    notFound()
  }
  return <FolderDetail orgSlug={orgSlug} data={data} role={actor.role} />
}
