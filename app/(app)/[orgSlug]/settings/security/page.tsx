import { Ban, Fingerprint, KeyRound, Laptop, MessageSquareLock, Repeat2, ShieldCheck } from "lucide-react"
import { requirePageRole } from "@/lib/access"
import { ChangePassword } from "@/components/account/change-password"
import { SignedInDevices } from "@/components/account/signed-in-devices"
import { auth } from "@/lib/auth"
import { mySignIns } from "@/lib/sign-in-sessions"
import { SettingsHeader } from "@/components/settings/settings-header"
import { CHAT_RETENTION_DAYS } from "@/lib/agent/conversations"

export const metadata = { title: "Password and security" }

const HABITS = [
  { icon: Repeat2, title: "Use it only here", text: "Not the same password as any other website." },
  { icon: Ban, title: "Never share it", text: "Not even with HR or IT. Nobody here will ask for it." },
  { icon: Fingerprint, title: "Make it long", text: "A few random words is easy to remember and hard to guess." },
]

export default async function SecurityPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>
}) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const devices = await mySignIns(actor.userId, (await auth())?.user.sid)
  const now = new Date().getTime()

  return (
    <>
      <SettingsHeader icon={ShieldCheck} title="Password and security" description="Change the password you use to sign in, and see how your data is kept private." />

      <section aria-labelledby="pw-heading" className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex items-center gap-3 border-b border-line px-5 py-4 sm:px-6">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><KeyRound className="h-5 w-5" /></span>
          <div>
            <h3 id="pw-heading" className="text-[15px] font-semibold text-ink">Change password</h3>
            <p className="text-xs text-muted">Type your current password, then the new one twice.</p>
          </div>
        </div>
        <ChangePassword orgSlug={orgSlug} />
      </section>

      <section aria-labelledby="devices-heading" className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex items-center gap-3 border-b border-line px-5 py-4 sm:px-6">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Laptop className="h-5 w-5" /></span>
          <div>
            <h3 id="devices-heading" className="text-[15px] font-semibold text-ink">Signed-in devices</h3>
            <p className="text-xs text-muted">Where your account is signed in now. Sign out any you do not recognise, then change your password.</p>
          </div>
        </div>
        <SignedInDevices orgSlug={orgSlug} devices={devices} now={now} />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section aria-labelledby="habits-heading" className="rounded-2xl border border-line bg-white p-5 sm:p-6">
          <h3 id="habits-heading" className="text-[15px] font-semibold text-ink">Good habits</h3>
          <ul className="mt-4 space-y-2.5">
            {HABITS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-3 rounded-xl bg-page/70 p-3">
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-white text-brand ring-1 ring-line" aria-hidden><Icon className="h-4 w-4" /></span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{title}</p>
                  <p className="mt-0.5 text-[13px] leading-snug text-muted">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="chats-heading" className="rounded-2xl border border-line bg-white p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700" aria-hidden>
              <MessageSquareLock className="h-5 w-5" />
            </span>
            <h3 id="chats-heading" className="text-[15px] font-semibold text-ink">HR assistant chats</h3>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Your chats are visible only to you, admins included. A chat is deleted {CHAT_RETENTION_DAYS} days after its
            last message. Only questions and answers are kept, not the data the assistant looked up.
          </p>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">Deleted after {CHAT_RETENTION_DAYS} days</span>
        </section>
      </div>
    </>
  )
}
