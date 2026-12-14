"use client"

import { useMemo, useState, useTransition } from "react"
import { changeRole, setUserActive, cancelInvite } from "@/server/actions/users"
import { createInvite } from "@/server/actions/invites"
import { cn } from "@/lib/utils"

export type UserRow = {
  id: string
  name: string
  email: string
  designation: string | null
  role: string
  isActive: boolean
  signIn: "ready" | "invited" | "none"
  isSelf: boolean
}

export type InviteRow = {
  id: string
  email: string
  name: string
  employeeId: string | null
  expiresAt: string
}

const ROLES = [
  { value: "SUPER_ADMIN", label: "Super Admin" },
  { value: "HR_ADMIN", label: "HR Admin" },
  { value: "HR_MANAGER", label: "HR Manager" },
  { value: "MANAGER", label: "Manager" },
  { value: "EMPLOYEE", label: "Employee" },
]

const ROLE_LABEL = Object.fromEntries(ROLES.map((r) => [r.value, r.label]))

// What each role can do today. Keep in step with the role lists on the pages.
const ROLE_SUMMARY: { role: string; can: string }[] = [
  { role: "Super Admin", can: "Everything an HR Admin can do, and manage other Super Admins." },
  { role: "HR Admin", can: "All employees and their personal details, add and import employees, approve any leave or timesheet, workspace settings, users and roles, plan and billing." },
  { role: "HR Manager", can: "All employees and their personal details, add and import employees, approve any leave or timesheet, analytics. No workspace settings." },
  { role: "Manager", can: "Approve leave and timesheets for their direct reports, see their team's report and leave balances." },
  { role: "Employee", can: "Their own profile, leave, attendance, timesheets and help desk tickets, and the employee directory." },
]

const SIGN_IN_LABEL: Record<UserRow["signIn"], string> = {
  ready: "Password set",
  invited: "Invite sent",
  none: "Not invited",
}

type Props = {
  orgSlug: string
  actorRole: string
  users: UserRow[]
  invites: InviteRow[]
  seatsUsed: number
  maxSeats: number
}

export function UsersAndRoles({ orgSlug, actorRole, users, invites, seatsUsed, maxSeats }: Props) {
  const [query, setQuery] = useState("")
  const [show, setShow] = useState<"all" | "active" | "off">("all")
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const isSuper = actorRole === "SUPER_ADMIN"

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return users.filter(
      (u) =>
        (show === "all" || (show === "active" ? u.isActive : !u.isActive)) &&
        (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
    )
  }, [users, query, show])

  function run(fn: () => Promise<{ ok: boolean; message?: string; link?: string }>) {
    setMessage(null)
    setLink(null)
    startTransition(async () => {
      const res = await fn()
      setMessage({ text: res.message ?? (res.ok ? "Done" : "Something went wrong"), error: !res.ok })
      if (res.link) setLink(res.link)
    })
  }

  function onRole(u: UserRow, role: string) {
    if (role === u.role) return
    if (!confirm(`Change ${u.name} from ${ROLE_LABEL[u.role]} to ${ROLE_LABEL[role]}?`)) return
    run(() => changeRole(orgSlug, u.id, role))
  }

  function onActive(u: UserRow) {
    const verb = u.isActive ? "Switch off" : "Switch on"
    const note = u.isActive ? " They will be signed out on their next click." : ""
    if (!confirm(`${verb} ${u.name}'s account?${note}`)) return
    run(() => setUserActive(orgSlug, u.id, !u.isActive))
  }

  const nearlyFull = seatsUsed / Math.max(maxSeats, 1) >= 0.8
  const seatPct = Math.min(100, Math.round((seatsUsed / Math.max(maxSeats, 1)) * 100))
  const counts = {
    active: users.filter((u) => u.isActive).length,
    ready: users.filter((u) => u.signIn === "ready").length,
    admins: users.filter((u) => u.role === "SUPER_ADMIN" || u.role === "HR_ADMIN").length,
  }
  const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()
  const field = "h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"

  return (
    <div className="space-y-5">
      {/* Figures */}
      <section aria-label="Users summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4">
        <div className="bg-white px-5 py-4">
          <span className="block text-[26px] font-semibold leading-none text-ink tabular-nums">{seatsUsed}<span className="text-base font-medium text-muted"> / {maxSeats}</span></span>
          <span className="mt-2 block text-sm text-muted">Seats in use</span>
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-page">
            <span className={cn("block h-full rounded-full", nearlyFull ? "bg-amber-500" : "bg-brand")} style={{ width: `${seatPct}%` }} />
          </span>
        </div>
        {[
          { label: "Switched on", value: counts.active },
          { label: "Can sign in", value: counts.ready },
          { label: "Admins", value: counts.admins },
        ].map((f) => (
          <div key={f.label} className="bg-white px-5 py-4">
            <span className="block text-[26px] font-semibold leading-none text-ink tabular-nums">{f.value}</span>
            <span className="mt-2 block text-sm text-muted">{f.label}</span>
          </div>
        ))}
      </section>

      {message && (
        <div role="status" className={cn("rounded-lg border px-4 py-3 text-sm", message.error ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-800")}>
          {message.text}
          {link && (
            <div className="mt-2 flex items-center gap-2">
              <input readOnly value={link} className="h-9 flex-1 rounded-lg border border-gray-300 bg-white px-3 text-xs text-ink" onFocus={(e) => e.target.select()} />
              <button type="button" className="h-9 rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark" onClick={() => navigator.clipboard.writeText(link)}>Copy link</button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 2xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:items-start">
        {/* People */}
        <section aria-labelledby="people-heading" className="overflow-hidden rounded-xl border border-line bg-white">
          <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:px-5">
            <h2 id="people-heading" className="text-[15px] font-semibold text-ink">People</h2>
            <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:justify-end">
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or email" aria-label="Search people" className={cn(field, "w-full sm:w-64")} />
              <select value={show} onChange={(e) => setShow(e.target.value as typeof show)} aria-label="Show" className={field}>
                <option value="all">Everyone</option>
                <option value="active">Switched on</option>
                <option value="off">Switched off</option>
              </select>
            </div>
          </div>
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="sticky top-0 z-10 bg-page text-left text-xs text-muted">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-medium">Person</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Role</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Sign-in</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-medium">Account</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((u) => {
                  const locked = u.isSelf || (!isSuper && u.role === "SUPER_ADMIN")
                  const why = u.isSelf ? "You cannot change your own account" : "Only a Super Admin can change a Super Admin"
                  return (
                    <tr key={u.id} className={cn("hover:bg-page/50", !u.isActive && "bg-page/60")}>
                      <td className="px-5 py-3">
                        <span className="flex items-center gap-3">
                          <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold", u.isActive ? "bg-brand-tint text-brand" : "bg-page text-gray-400")} aria-hidden>
                            {initials(u.name)}
                          </span>
                          <span className="min-w-0">
                            <span className={cn("block truncate font-medium", u.isActive ? "text-ink" : "text-gray-400")}>
                              {u.name}
                              {u.isSelf && <span className="ml-1.5 rounded bg-brand-tint px-1.5 py-0.5 text-[10px] font-semibold text-brand">You</span>}
                            </span>
                            <span className="block truncate text-xs text-muted">{u.email}{u.designation ? ` · ${u.designation}` : ""}</span>
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <select
                          value={u.role}
                          disabled={locked || pending}
                          title={locked ? why : undefined}
                          onChange={(e) => onRole(u, e.target.value)}
                          aria-label={`Role for ${u.name}`}
                          className={cn(field, "h-8 disabled:cursor-not-allowed disabled:border-line disabled:bg-page disabled:text-muted")}
                        >
                          {ROLES.filter((r) => isSuper || r.value !== "SUPER_ADMIN" || u.role === "SUPER_ADMIN").map((r) => (
                            <option key={r.value} value={r.value}>{r.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                          <span className={cn("h-1.5 w-1.5 rounded-full", u.signIn === "ready" ? "bg-emerald-500" : u.signIn === "invited" ? "bg-amber-500" : "bg-gray-300")} aria-hidden />
                          {SIGN_IN_LABEL[u.signIn]}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={u.isActive}
                          aria-label={`${u.isActive ? "Switch off" : "Switch on"} ${u.name}`}
                          disabled={locked || pending}
                          title={locked ? why : undefined}
                          onClick={() => onActive(u)}
                          className={cn(
                            "relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                            u.isActive ? "bg-emerald-500" : "bg-gray-300"
                          )}
                        >
                          <span className={cn("inline-block h-5 w-5 rounded-full bg-white shadow transition-transform", u.isActive ? "translate-x-[22px]" : "translate-x-0.5")} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
                {visible.length === 0 && (
                  <tr><td colSpan={4} className="px-5 py-10 text-center text-sm text-muted">No one matches.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line bg-page/60 px-5 py-2.5 text-xs text-muted">{visible.length} of {users.length} people shown</p>
        </section>

        <div className="space-y-5">
          {/* Invites */}
          <section aria-labelledby="invites-heading" className="overflow-hidden rounded-xl border border-line bg-white">
            <h2 id="invites-heading" className="flex items-center justify-between border-b border-line px-5 py-3.5 text-[15px] font-semibold text-ink">
              Pending invites <span className="rounded-full bg-page px-2 py-0.5 text-xs font-semibold text-muted">{invites.length}</span>
            </h2>
            {invites.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted">No invites waiting to be accepted.</p>
            ) : (
              <ul className="max-h-80 divide-y divide-line overflow-y-auto">
                {invites.map((i) => (
                  <li key={i.id} className="px-5 py-3 text-sm">
                    <p className="truncate font-medium text-ink">{i.name}</p>
                    <p className="truncate text-xs text-muted">{i.email} · expires {new Date(i.expiresAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</p>
                    <div className="mt-2 flex gap-2">
                      {i.employeeId && (
                        <button type="button" disabled={pending} onClick={() => run(() => createInvite(orgSlug, i.employeeId!))} className="h-8 rounded-lg border border-gray-300 px-3 text-xs font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-50">
                          Send a new link
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => confirm(`Cancel the invite for ${i.email}?`) && run(() => cancelInvite(orgSlug, i.id))}
                        className="h-8 rounded-lg px-3 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        Cancel invite
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Roles */}
          <section aria-labelledby="roles-heading" className="overflow-hidden rounded-xl border border-line bg-white">
            <h2 id="roles-heading" className="border-b border-line px-5 py-3.5 text-[15px] font-semibold text-ink">What each role can do</h2>
            <dl className="divide-y divide-line">
              {ROLE_SUMMARY.map((r) => (
                <div key={r.role} className="px-5 py-3">
                  <dt className="text-sm font-semibold text-ink">{r.role}</dt>
                  <dd className="mt-0.5 text-xs leading-relaxed text-muted">{r.can}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </div>
  )
}
