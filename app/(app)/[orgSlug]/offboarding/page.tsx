import { redirect } from "next/navigation"

// The exit clearance is a page of the HR desk
export default async function OffboardingPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  redirect(`/${orgSlug}/hr-desk/clearance`)
}
