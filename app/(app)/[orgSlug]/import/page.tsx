import { redirect } from "next/navigation"

// The old import wizard is gone. Importing employees now happens on the People page, in the
// Add employee box. The workspace part of the address is kept, so old bookmarks still work.
export default async function ImportRedirectPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>
}) {
  const { orgSlug } = await params
  redirect(`/${orgSlug}/people`)
}