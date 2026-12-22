import { redirect } from "next/navigation"

// The onboarding checklist is a page of the HR desk
export default async function OnboardingPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  redirect(`/${orgSlug}/hr-desk/onboarding`)
}
