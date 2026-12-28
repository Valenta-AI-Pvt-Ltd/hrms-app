import Link from "next/link"
import { ArrowLeft, Info, Mail } from "lucide-react"
import { AuthShell, inputClass, labelClass, primaryButtonClass } from "@/components/auth/auth-shell"
import { RequiredMark } from "@/components/ui/required-mark"

/*
  UI ONLY: password reset is pending.
  Needs an email service (Resend key + verified domain) and a reset-token table before it can work.
  Until then the form is shown switched off with a "Coming soon" label, so nothing is promised.
  Next screen in the flow (also UI only): /reset-password
*/
export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 mb-6 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to sign in
      </Link>

      <div className="mb-6">
        <span className="inline-block mb-3 text-xs font-bold uppercase tracking-[0.08em] px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200">
          Coming soon
        </span>
        <h2 className="text-[30px] font-bold tracking-tight text-ink">Forgot your password?</h2>
        <p className="text-[15px] text-muted mt-2">
          Enter your work email and we&apos;ll send you a link to set a new password.
        </p>
      </div>

      <form aria-disabled="true" className="space-y-5">
        <fieldset disabled className="space-y-5">
          <div>
            <label htmlFor="email" className={labelClass}>Work email<RequiredMark /></label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-gray-400" aria-hidden />
              <input
                id="email"
                type="email"
                placeholder="you@company.com"
                className={`${inputClass} pl-11 disabled:bg-page disabled:cursor-not-allowed`}
                style={{ paddingLeft: 44 }}
              />
            </div>
          </div>
          <button type="button" className={`${primaryButtonClass} disabled:cursor-not-allowed`}>
            Send reset link
          </button>
        </fieldset>
      </form>

      <div role="note" className="mt-6 flex items-start gap-3 rounded-xl bg-brand-tint px-4 py-3.5 text-sm text-ink">
        <Info className="h-5 w-5 text-brand flex-shrink-0 mt-px" aria-hidden />
        <p>Password reset isn&apos;t available yet. Please contact your HR admin for help signing in.</p>
      </div>
    </AuthShell>
  )
}
