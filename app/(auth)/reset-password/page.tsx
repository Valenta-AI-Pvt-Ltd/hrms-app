import Link from "next/link"
import { ArrowLeft, Info, Lock } from "lucide-react"
import { AuthShell, inputClass, labelClass, primaryButtonClass } from "@/components/auth/auth-shell"
import { RequiredMark } from "@/components/ui/required-mark"

/*
  UI ONLY: the "set a new password" screen people will reach from the reset email.
  Pending backend: reset-token check and password update. Shown switched off until then.
*/
const FIELDS = [
  { id: "password", label: "New password", placeholder: "At least 8 characters" },
  { id: "confirm", label: "Confirm new password", placeholder: "Type it again" },
]

export default function ResetPasswordPage() {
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
        <h2 className="text-[30px] font-bold tracking-tight text-ink">Set a new password</h2>
        <p className="text-[15px] text-muted mt-2">Choose a password you haven&apos;t used here before.</p>
      </div>

      <form aria-disabled="true">
        <fieldset disabled className="space-y-5">
          {FIELDS.map((f) => (
            <div key={f.id}>
              <label htmlFor={f.id} className={labelClass}>{f.label}<RequiredMark /></label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-gray-400" aria-hidden />
                <input
                  id={f.id}
                  type="password"
                  placeholder={f.placeholder}
                  className={`${inputClass} disabled:bg-page disabled:cursor-not-allowed`}
                  style={{ paddingLeft: 44 }}
                />
              </div>
            </div>
          ))}
          <ul className="text-xs text-muted space-y-1 pl-1">
            <li>• At least 8 characters</li>
            <li>• Both passwords must match</li>
          </ul>
          <button type="button" className={`${primaryButtonClass} disabled:cursor-not-allowed`}>
            Update password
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
