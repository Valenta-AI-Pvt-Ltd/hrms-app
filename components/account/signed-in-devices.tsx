"use client"

import { useRouter } from "next/navigation"
import { LogOut, Monitor, Smartphone } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { headBtn } from "@/components/analytics/module-head"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import type { SignedIn } from "@/lib/sign-in-sessions"
import { signOutDevice, signOutOtherDevices } from "@/server/actions/account"

const phone = (device: string) => /iPhone|Android/.test(device)

/** "5 minutes ago", "3 hours ago", or the date for anything older than a day */
function ago(iso: string, now: number, day: (d: string) => string): string {
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000))
  if (min < 5) return "Active now"
  if (min < 60) return `Active ${min} minutes ago`
  const h = Math.round(min / 60)
  return h < 24 ? `Active ${h} ${h === 1 ? "hour" : "hours"} ago` : `Active ${day(iso)}`
}

/* Where this account is signed in. Each browser can be signed out from here; this one uses the menu's Sign out. */
export function SignedInDevices({ orgSlug, devices, now }: { orgSlug: string; devices: SignedIn[]; now: number }) {
  const show = useDisplay()
  const router = useRouter()
  const { pending, message, run } = useRun()
  const others = devices.filter((d) => !d.current).length
  const refresh = () => router.refresh()
  return (
    <div>
      <ul className="divide-y divide-[#f1f3f5]">
        {devices.map((d) => {
          const Icon = phone(d.device) ? Smartphone : Monitor
          return (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5 sm:px-6">
              <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-page text-[#374151]" aria-hidden><Icon className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                  {d.device}
                  {d.current && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">This device</span>}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {d.current ? "Active now" : ago(d.lastSeenAt, now, (x) => show.day(x, { day: "numeric", month: "short", year: "numeric" }))} · Signed in {show.dateTime(d.signedInAt)}
                </p>
              </div>
              {!d.current && (
                <button type="button" disabled={pending} onClick={() => run(() => signOutDevice(orgSlug, d.id), refresh)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-[13px] font-semibold text-ink hover:border-red-300 hover:text-red-700 disabled:opacity-60">
                  <LogOut className="h-4 w-4" aria-hidden /> Sign out
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3.5 sm:px-6">
        <button type="button" disabled={pending || others === 0} onClick={() => { if (window.confirm("Sign out of every other device? You stay signed in here.")) run(() => signOutOtherDevices(orgSlug), refresh) }} className={headBtn}>
          <LogOut aria-hidden /> Sign out of all other devices
        </button>
        <p className="text-xs text-muted">{others === 0 ? "You are signed in only here." : `Signed in on ${others} other ${others === 1 ? "device" : "devices"}.`} A device is signed out by itself after 12 hours without use, and 7 days after signing in.</p>
        <div className="w-full empty:hidden"><RunMessage message={message} /></div>
      </div>
    </div>
  )
}
