"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCheckIn } from "@/components/attendance/use-check-in"
import { MAX_REASON, type GeofenceMode } from "@/lib/geofence"
import { useNow } from "@/components/attendance/attendance-time"
import { PhotoMenu } from "@/components/people/photo-menu"
import { Avatar } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"
import type { DayStatus } from "@/server/my-space"

type Me = {
  code: string
  name: string
  image: string | null
  designation: string | null
  today: { checkIn: string | null; checkOut: string | null; mode: string | null; workAs: "office" | "wfh"; status: DayStatus }
}

type Props = {
  orgSlug: string
  greeting: string
  firstName: string
  dateLine: string
  orgName: string
  /** The cover's "..." menu */
  menu?: React.ReactNode
  /** Missing when the account is not linked to an employee record */
  me: Me | null
  /** Who I report to, shown under my name */
  manager?: { id: string; code: string; name: string; image: string | null } | null
  /** The workspace rule for checking in by location */
  geofence: GeofenceMode
  base: string
}

/**
 * Top of the Home overview: one navy card with the date, greeting and who you are on the left,
 * and today's work status, timer and check-in / check-out on the right.
 */
export function ProfileHero({ orgSlug, greeting, firstName, dateLine, orgName, menu, me, manager, base, geofence }: Props) {
  return (
    <section aria-label="You" className="relative grid overflow-hidden rounded-3xl bg-ink text-white motion-safe:animate-rise md:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex flex-col justify-between gap-6 p-6">
        {/* decorative rings in light steel */}
        <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute -bottom-28 -right-16 h-72 w-72 text-brand-light/15 motion-safe:animate-float">
          <circle cx="100" cy="100" r="60" fill="none" stroke="currentColor" strokeWidth="1" />
          <circle cx="100" cy="100" r="85" fill="none" stroke="currentColor" strokeWidth="1" />
        </svg>

        <div className="relative pr-12 md:pr-0">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-light">
              {dateLine} <span className="text-brand-light/50">·</span> {orgName}
            </p>
            <h1 className="mt-2 text-2xl font-bold leading-tight tracking-tight sm:text-[28px]">
              {greeting}, <span className="text-brand-light">{firstName}</span>
            </h1>
          </div>
        </div>

        {me && (
          <div className="relative flex min-w-0 items-center gap-5">
            <PhotoMenu orgSlug={orgSlug} code={me.code} name={me.name} image={me.image} avatarClassName="h-[100px] w-[100px] text-3xl ring-2 ring-white/10" />
            <div className="min-w-0">
              <p className="truncate text-xl font-semibold leading-tight">{me.name}</p>
              <p className="mt-1 truncate text-sm text-brand-light">
                {me.code}
                {me.designation ? ` · ${me.designation}` : ""}
              </p>
              {manager && (
                <Link
                  href={`${base}/people/${manager.id}`}
                  className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full bg-white/[0.08] py-1 pl-1 pr-3 text-sm transition-colors hover:bg-white/15"
                >
                  <Avatar name={manager.name} image={manager.image} className="h-6 w-6 text-[10px]" />
                  <span className="truncate">
                    <span className="text-brand-light">Reports to </span>
                    <span className="font-semibold">{manager.name}</span>
                  </span>
                </Link>
              )}
            </div>
          </div>
        )}
      </div>

      {me && <TodayPanel orgSlug={orgSlug} today={me.today} geofence={geofence} />}

      {menu && <div className="absolute right-4 top-4 z-10">{menu}</div>}
    </section>
  )
}

function time(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

function TodayPanel({ orgSlug, today, geofence }: { orgSlug: string; today: Me["today"]; geofence: GeofenceMode }) {
  const router = useRouter()
  const now = useNow(1000)
  const [reason, setReason] = useState("")
  const att = useCheckIn(orgSlug, geofence, () => { setReason(""); router.refresh() })
  const pending = att.pending
  const locating = att.step === "locating"

  const live = !!today.checkIn && !today.checkOut
  const ms = today.checkIn
    ? (today.checkOut ? new Date(today.checkOut).getTime() : now?.getTime() ?? new Date(today.checkIn).getTime()) - new Date(today.checkIn).getTime()
    : 0
  const t = Math.max(0, Math.floor(ms / 1000))
  const parts = [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60].map((n) => String(n).padStart(2, "0"))


  return (
    <div
      aria-label="Today's attendance"
      className="relative flex flex-col items-center justify-center p-6 pt-2 text-center md:pt-12"
    >
      {/* Status: decided by the backend (approved work-from-home request or work mode); text only */}
      <p className={cn("text-base font-semibold", today.status === "leave" && !today.checkIn ? "text-amber-300" : today.checkOut ? "text-white/60" : "text-brand-light")}>
        {today.status === "leave" && !today.checkIn ? "On Leave" : today.workAs === "wfh" ? "Work From Home" : "Work From Office"}
      </p>
      {today.checkOut && <p className="text-xs text-white/50">Checked out</p>}

      {/* Timer */}
      <div className="my-4 flex items-center justify-center gap-2" aria-label={`Worked today ${parts.join(":")}`} suppressHydrationWarning>
        {parts.map((p, i) => (
          <div key={i} className="flex items-center gap-2">
            {i > 0 && <span className="text-xl font-semibold text-white/40" aria-hidden>:</span>}
            <span
              className={cn(
                "flex h-12 w-14 items-center justify-center rounded-xl text-2xl font-semibold tabular-nums",
                live ? "bg-brand text-white" : today.checkIn ? "bg-brand/50 text-white" : "bg-brand/35 text-brand-light"
              )}
              suppressHydrationWarning
            >
              {p}
            </span>
          </div>
        ))}
      </div>

      {/* One action */}
      {!today.checkIn && today.status !== "leave" && att.askReason && (
        <form onSubmit={(e) => { e.preventDefault(); att.sendReason(reason) }} className="w-full max-w-xs space-y-2">
          <p role="alert" className="text-sm text-amber-200">{att.message}</p>
          <input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={MAX_REASON} autoFocus aria-label="Reason for checking in away from the office" placeholder="For example: client visit" className="h-10 w-full rounded-xl border border-white/15 bg-white/10 px-3 text-sm text-white placeholder:text-white/50 focus:border-white/60 focus:outline-none" />
          <div className="grid grid-cols-2 gap-2">
            <button type="submit" disabled={pending || !reason.trim()} className="h-10 rounded-xl bg-white text-sm font-semibold text-ink hover:bg-brand-tint disabled:opacity-60">{pending ? "Checking in…" : "Check-in"}</button>
            <button type="button" disabled={pending} onClick={() => { att.cancelReason(); setReason("") }} className="h-10 rounded-xl border border-white/30 text-sm font-semibold text-white hover:bg-white/10">Cancel</button>
          </div>
        </form>
      )}
      {!today.checkIn && today.status !== "leave" && !att.askReason && (
        <button
          type="button"
          disabled={pending}
          onClick={() => att.checkIn("auto")}
          className="inline-flex h-11 min-w-44 items-center justify-center rounded-xl bg-white px-6 text-sm font-semibold text-ink transition hover:bg-brand-tint disabled:opacity-60"
        >
          {locating ? "Getting your location…" : pending ? "Checking in…" : "Check-in"}
        </button>
      )}
      {live && (
        <button
          type="button"
          disabled={pending}
          onClick={() => att.checkOut("", today.workAs === "wfh")}
          className="inline-flex h-11 min-w-44 items-center justify-center rounded-xl border border-white/30 px-6 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-60"
        >
          {locating ? "Getting your location…" : pending ? "Checking out…" : "Check-out"}
        </button>
      )}
      {today.checkIn && (
        <p className="mt-3 text-xs text-white/50" suppressHydrationWarning>
          {now ? <>Checked in at {time(today.checkIn)}{today.checkOut ? ` · out at ${time(today.checkOut)}` : ""}</> : "\u00a0"}
        </p>
      )}
      {att.message && !att.askReason && <p role="alert" className="mt-2 text-sm text-red-300">{att.message}</p>}
    </div>
  )
}
