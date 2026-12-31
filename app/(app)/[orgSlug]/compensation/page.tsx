import { redirect } from "next/navigation"

/** Payroll took the place of this page. Old links still work. */
export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  redirect(`/${(await params).orgSlug}/payroll`)
}
