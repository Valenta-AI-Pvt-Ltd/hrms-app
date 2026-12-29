import { Info } from "lucide-react"
import { AuthShell } from "@/components/auth/auth-shell"
import { LinkForm } from "@/components/auth/link-form"
import { linkState } from "@/server/link-code"

export const metadata = { title: "Set your password", referrer: "no-referrer" as const }

/** The page an invite link opens. */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const link = await linkState("invite", token)

  return (
    <AuthShell>
      <div className="mb-6">
        <h2 className="text-[30px] font-bold tracking-tight text-ink">Welcome to HRMS</h2>
        {link && <p className="text-[15px] text-muted mt-2">Set a password to activate your account.</p>}
      </div>
      {link ? (
        <LinkForm kind="invite" token={token} email={link.email} codeNeeded={link.codeNeeded} />
      ) : (
        <div role="alert" className="flex items-start gap-3 rounded-xl bg-amber-50 px-4 py-3.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
          <Info className="h-5 w-5 flex-shrink-0 mt-px text-amber-600" aria-hidden />
          <p>This invite link is invalid or has expired. Ask HR for a new one. If you already set a password, go to the sign-in page.</p>
        </div>
      )}
    </AuthShell>
  )
}
