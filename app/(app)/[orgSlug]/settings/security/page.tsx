import { CheckCircle2, KeyRound, MessageSquareLock, ShieldCheck } from "lucide-react"
import { requirePageRole } from "@/lib/access"
import { ChangePassword } from "@/components/account/change-password"
import { SettingsHeader } from "@/components/settings/settings-header"
import { CHAT_RETENTION_DAYS } from "@/lib/agent/conversations"

export const metadata = { title: "Password and security" }

export default async function SecurityPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>
}) {
  const { orgSlug } = await params
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])

  return (
    <>
      <SettingsHeader icon={ShieldCheck} title="Password and security" description="Change the password you use to sign in, and see how your data is kept private." />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <section aria-labelledby="pw-heading" className="overflow-hidden rounded-xl border border-line bg-white">
          <div className="flex items-center gap-3 border-b border-line px-5 py-4">
            <KeyRound className="h-[18px] w-[18px] text-brand" aria-hidden />
            <div>
              <h3 id="pw-heading" className="text-[15px] font-semibold text-ink">Change password</h3>
              <p className="text-xs text-muted">You stay signed in on this device after changing it.</p>
            </div>
          </div>
          <ChangePassword orgSlug={orgSlug} />
        </section>

        <div className="space-y-5">
          <section aria-labelledby="tips-heading" className="rounded-xl border border-line bg-white p-5">
            <h3 id="tips-heading" className="text-[15px] font-semibold text-ink">A strong password</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-muted">
              {["At least 10 characters", "A mix of words, numbers and symbols", "Not used on any other website", "Never shared, even with HR or IT"].map((t) => (
                <li key={t} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" aria-hidden /> {t}
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="chats-heading" className="rounded-xl border border-line bg-white p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden>
              <MessageSquareLock className="h-5 w-5" />
            </span>
            <h3 id="chats-heading" className="mt-3 text-[15px] font-semibold text-ink">HR assistant chats</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Your chats are visible only to you, admins included. A chat is deleted {CHAT_RETENTION_DAYS} days after its
              last message. Only questions and answers are kept, not the data the assistant looked up.
            </p>
          </section>
        </div>
      </div>
    </>
  )
}
