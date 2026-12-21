import { Gate } from "@/components/onboarding/gate"
import { Wizard } from "@/components/onboarding/wizard"
import { formForToken, joinerByToken } from "@/server/joiner-form"

export const metadata = { title: "Pre-onboarding · Valenta" }

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-page">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-4xl items-center gap-2 px-4 py-4">
          <span className="text-lg font-semibold tracking-tight text-brand">VALENTA</span>
          <span className="text-sm text-muted">Pre-onboarding</span>
        </div>
      </header>
      <div className="mx-auto max-w-4xl px-4 py-8">{children}</div>
    </main>
  )
}

function Message({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-line bg-white p-8 text-center">
      <h1 className="text-lg font-semibold text-ink">{title}</h1>
      <p className="mt-2 text-sm text-muted">{body}</p>
    </div>
  )
}

export default async function OnboardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const info = await joinerByToken(token)

  if (info.state === "unknown") return <Shell><Message title="This link is not valid" body="Check the link in your email, or ask HR to send it again." /></Shell>
  if (info.state === "expired") return <Shell><Message title="This link has expired" body="Pre-onboarding links are valid for 7 days. Ask HR for a new one." /></Shell>
  if (info.state === "done") return <Shell><Message title="You're all set" body="Your onboarding is complete. Please sign in to the app with the details HR sent you." /></Shell>

  const form = await formForToken(token)
  return <Shell>{form ? <Wizard data={form} /> : <Gate token={token} name={info.name} email={info.email} />}</Shell>
}
