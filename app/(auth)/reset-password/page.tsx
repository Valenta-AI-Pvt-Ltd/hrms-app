import Link from "next/link"
import { ArrowLeft, Info } from "lucide-react"
import { AuthShell, primaryButtonClass } from "@/components/auth/auth-shell"
import { LinkForm } from "@/components/auth/link-form"
import { linkState } from "@/server/link-code"

export const metadata = { title: "Set a new password" }

/** Step 2 of password reset: the page the emailed link opens. */
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams
  const link = await linkState("reset", token)

  return (
    <AuthShell>
      <Link href="/login" className="inline-flex items-center gap-1.5 mb-6 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to sign in
      </Link>

      <div className="mb-6">
        <h2 className="text-[30px] font-bold tracking-tight text-ink">Set a new password</h2>
        {link && <p className="text-[15px] text-muted mt-2">Choose a new password for your account.</p>}
      </div>

      {link ? (
        <LinkForm kind="reset" token={token} email={link.email} codeNeeded={link.codeNeeded} />
      ) : (
        <div className="space-y-5">
          <div role="alert" className="flex items-start gap-3 rounded-xl bg-amber-50 px-4 py-3.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
            <Info className="h-5 w-5 flex-shrink-0 mt-px text-amber-600" aria-hidden />
            <p>This reset link is invalid or has expired. Links work once, for 30 minutes.</p>
          </div>
          <Link href="/forgot-password" className={`${primaryButtonClass} inline-flex items-center justify-center`}>Ask for a new link</Link>
        </div>
      )}
    </AuthShell>
  )
}
