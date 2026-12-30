"use client"

import { SHORT_DATE } from "@/lib/display"
import { useDisplay } from "@/components/display-provider"
import { useMemo, useState, useTransition } from "react"
import { changeRole, setUserActive, cancelInvite } from "@/server/actions/users"
import { createInvite } from "@/server/actions/invites"
import { cn } from "@/lib/utils"
import { Avatar } from "@/components/ui/avatar"
import { Check, Minus, Search } from "lucide-react"

export type UserRow = {
  id: string
  name: string
  image: string | null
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

// What each role can do today, in the order SUPER_ADMIN, HR_ADMIN, HR_MANAGER, MANAGER, EMPLOYEE.
// true is yes, false is no, and a word is "yes, but only this much". Keep in step with the role lists on the pages.
type Can = boolean | string
const ABILITIES: { what: string; by: [Can, Can, Can, Can, Can] }[] = [
  { what: "Own profile, leave, attendance and timesheets", by: [true, true, true, true, true] },
  { what: "Employee directory and help desk requests", by: [true, true, true, true, true] },
  { what: "Approve leave and timesheets", by: ["Anyone", "Anyone", "Anyone", "Their team", false] },
  { what: "Analytics and forecasting", by: [true, true, true, "Their team", false] },
  { what: "All employees and their personal details", by: [true, true, true, false, false] },
  { what: "Add and import employees", by: [true, true, true, false, false] },
  { what: "Compensation", by: [true, true, true, false, false] },
  { what: "Workspace settings, users and roles", by: [true, true, false, false, false] },
  { what: "Plan and billing", by: [true, true, false, false, false] },
  { what: "API keys", by: [true, false, false, false, false] },
  { what: "Manage other Super Admins", by: [true, false, false, false, false] },
]

// One quiet colour per role, for its dot and chip
const ROLE_DOT: Record<string, string> = {
  SUPER_ADMIN: "bg-violet-500",
  HR_ADMIN: "bg-brand",
  HR_MANAGER: "bg-sky-500",
  MANAGER: "bg-amber-500",
  EMPLOYEE: "bg-gray-400",
}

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
  const display = useDisplay()
  const [query, setQuery] = useState("")
  const [show, setShow] = useState<"all" | "active" | "off">("all")
  const [roleOf, setRoleOf] = useState<string>("all")
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const isSuper = actorRole === "SUPER_ADMIN"

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return users.filter(
      (u) =>
        (show === "all" || (show === "active" ? u.isActive : !u.isActive)) &&
        (roleOf === "all" || u.role === roleOf) &&
        (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
    )
  }, [users, query, show, roleOf])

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
  const perRole = Object.fromEntries(ROLES.map((r) => [r.value, users.filter((u) => u.role === r.value).length]))
  const field = "h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"

  return (
    <div className="space-y-5">
      {/* Figures */}
      <section aria-label="Users summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-4">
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

      {/* People: fits its card, no inner scrolling. Sign-in moves under the name on narrower screens. */}
      <section aria-labelledby="people-heading" className="@container overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:px-5">
          <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center">
            <h2 id="people-heading" className="text-[15px] font-semibold text-ink">People</h2>
            <div className="flex flex-1 flex-col gap-2 @md:flex-row @2xl:justify-end">
              <label className="relative block w-full @md:flex-1 @2xl:max-w-64">
                <span className="sr-only">Search people</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or email" className={cn(field, "w-full pl-9")} />
              </label>
              <select value={show} onChange={(e) => setShow(e.target.value as typeof show)} aria-label="Show" className={field}>
                <option value="all">Everyone</option>
                <option value="active">Switched on</option>
                <option value="off">Switched off</option>
              </select>
            </div>
          </div>
          <div role="group" aria-label="Filter by role" className="flex flex-wrap gap-2">
            {[{ value: "all", label: "All roles" }, ...ROLES].map((r) => {
              const on = roleOf === r.value
              const n = r.value === "all" ? users.length : perRole[r.value]
              return (
                <button key={r.value} type="button" aria-pressed={on} onClick={() => setRoleOf(r.value)} className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors", on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-gray-300")}>
                  {r.value !== "all" && <span aria-hidden className={cn("h-2 w-2 rounded-full", ROLE_DOT[r.value])} />}
                  {r.label}
                  <span className={cn("tabular-nums", on ? "text-white/70" : "text-muted")}>{n}</span>
                </button>
              )
            })}
          </div>
        </div>
        <table className="w-full table-fixed text-sm">
          <thead className="bg-page text-left text-xs text-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium sm:px-5">Person</th>
              <th scope="col" className="w-[9.5rem] px-2 py-2.5 font-medium sm:w-44 sm:px-3">Role</th>
              <th scope="col" className="hidden w-36 px-3 py-2.5 font-medium xl:table-cell">Sign-in</th>
              <th scope="col" className="w-[4.5rem] px-4 py-2.5 text-right font-medium sm:w-24 sm:px-5"><span className="hidden sm:inline">Account</span><span className="sm:hidden">On</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visible.map((u) => {
              const locked = u.isSelf || (!isSuper && u.role === "SUPER_ADMIN")
              const why = u.isSelf ? "You cannot change your own account" : "Only a Super Admin can change a Super Admin"
              const signIn = (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                  <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", u.signIn === "ready" ? "bg-emerald-500" : u.signIn === "invited" ? "bg-amber-500" : "bg-gray-300")} aria-hidden />
                  {SIGN_IN_LABEL[u.signIn]}
                </span>
              )
              return (
                <tr key={u.id} className={cn("hover:bg-page/50", !u.isActive && "bg-page/60")}>
                  <td className="px-4 py-3 sm:px-5">
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar name={u.name} image={u.image} className={cn("hidden h-9 w-9 shrink-0 text-xs sm:flex", !u.isActive && "bg-page text-gray-400")} />
                      <span className="min-w-0">
                        <span className={cn("flex min-w-0 items-center gap-1.5 font-medium", u.isActive ? "text-ink" : "text-gray-400")}>
                          <span className="truncate">{u.name}</span>
                          {u.isSelf && <span className="shrink-0 rounded bg-brand-tint px-1.5 py-0.5 text-[10px] font-semibold text-brand">You</span>}
                        </span>
                        <span className="block truncate text-xs text-muted" title={u.email}>{u.email}{u.designation ? ` · ${u.designation}` : ""}</span>
                        <span className="mt-1 block xl:hidden">{signIn}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-2 py-3 sm:px-3">
                    <span className="relative block">
                      <span aria-hidden className={cn("pointer-events-none absolute left-2.5 top-1/2 hidden h-2 w-2 -translate-y-1/2 rounded-full sm:block", ROLE_DOT[u.role])} />
                      <select
                        value={u.role}
                        disabled={locked || pending}
                        title={locked ? why : undefined}
                        onChange={(e) => onRole(u, e.target.value)}
                        aria-label={`Role for ${u.name}`}
                        className={cn(field, "h-8 w-full pl-2 pr-6 text-[13px] sm:pl-6 disabled:cursor-not-allowed disabled:border-line disabled:bg-page disabled:text-muted")}
                      >
                        {ROLES.filter((r) => isSuper || r.value !== "SUPER_ADMIN" || u.role === "SUPER_ADMIN").map((r) => (
                          <option key={r.value} value={r.value}>{r.label}</option>
                        ))}
                      </select>
                    </span>
                  </td>
                  <td className="hidden px-3 py-3 xl:table-cell">{signIn}</td>
                  <td className="px-4 py-3 text-right sm:px-5">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={u.isActive}
                      aria-label={`${u.isActive ? "Switch off" : "Switch on"} ${u.name}`}
                      disabled={locked || pending}
                      title={locked ? why : undefined}
                      onClick={() => onActive(u)}
                      className={cn("relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50", u.isActive ? "bg-emerald-500" : "bg-gray-300")}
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
        <p className="border-t border-line bg-page/60 px-5 py-2.5 text-xs text-muted">{visible.length} of {users.length} people shown</p>
      </section>

      <div className="grid grid-cols-1 gap-5 2xl:grid-cols-[minmax(0,1fr)_20rem] 2xl:items-start">
        {/* What each role can do */}
        <section aria-labelledby="roles-heading" className="@container overflow-hidden rounded-2xl border border-line bg-white">
          <div className="border-b border-line px-5 py-4">
            <h2 id="roles-heading" className="text-[15px] font-semibold text-ink">What each role can do</h2>
            <p className="mt-0.5 text-xs text-muted">Higher roles can do everything the roles to their right can.</p>
          </div>
          {/* When there is room: a grid of roles and what they can do */}
          <table className="hidden w-full table-fixed text-sm @2xl:table">
            <thead className="bg-page text-xs text-muted">
              <tr>
                <th scope="col" className="px-5 py-2.5 text-left font-medium">Can</th>
                {ROLES.map((r) => (
                  <th key={r.value} scope="col" className="w-[13%] px-1 py-3 text-center align-bottom font-medium">
                    <span className="flex flex-col items-center gap-1 leading-tight">
                      <span aria-hidden className={cn("h-2 w-2 rounded-full", ROLE_DOT[r.value])} />
                      <span className="font-semibold text-ink">{r.label}</span>
                      <span className="tabular-nums">{perRole[r.value]}</span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ABILITIES.map((a) => (
                <tr key={a.what}>
                  <th scope="row" className="px-5 py-2.5 text-left text-[13px] font-normal text-ink">{a.what}</th>
                  {a.by.map((c, i) => (
                    <td key={i} className="px-1 py-2.5 text-center">
                      {c === true ? <span className="inline-grid h-6 w-6 place-items-center rounded-full bg-emerald-50 text-emerald-700"><Check className="h-3.5 w-3.5" strokeWidth={3} aria-label="Yes" /></span>
                        : c === false ? <Minus className="mx-auto h-4 w-4 text-gray-300" aria-label="No" />
                        : <span className="inline-block whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{c}</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {/* Narrow: each role and what it can do */}
          <dl className="divide-y divide-line @2xl:hidden">
            {ROLES.map((r, i) => (
              <div key={r.value} className="px-5 py-3">
                <dt className="flex items-center gap-1.5 text-sm font-semibold text-ink"><span aria-hidden className={cn("h-2 w-2 rounded-full", ROLE_DOT[r.value])} />{r.label}<span className="font-normal text-muted">· {perRole[r.value]}</span></dt>
                <dd className="mt-1.5 flex flex-wrap gap-1.5">
                  {ABILITIES.filter((a) => a.by[i] !== false).map((a) => (
                    <span key={a.what} className="rounded-full bg-page px-2.5 py-1 text-[11px] text-ink">{a.what}{typeof a.by[i] === "string" ? ` (${String(a.by[i]).toLowerCase()})` : ""}</span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Invites */}
        <section aria-labelledby="invites-heading" className="overflow-hidden rounded-2xl border border-line bg-white">
          <h2 id="invites-heading" className="flex items-center justify-between border-b border-line px-5 py-4 text-[15px] font-semibold text-ink">
            Pending invites <span className="rounded-full bg-page px-2 py-0.5 text-xs font-semibold text-muted">{invites.length}</span>
          </h2>
          {invites.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted">No invites waiting to be accepted.</p>
          ) : (
            <ul className="divide-y divide-line">
              {invites.map((i) => (
                <li key={i.id} className="px-5 py-3 text-sm">
                  <p className="truncate font-medium text-ink">{i.name}</p>
                  <p className="truncate text-xs text-muted">{i.email} · expires {display.on(i.expiresAt, SHORT_DATE)}</p>
                  <div className="mt-2 flex gap-2">
                    {i.employeeId && (
                      <button type="button" disabled={pending} onClick={() => run(() => createInvite(orgSlug, i.employeeId!))} className="h-8 rounded-full border border-gray-300 px-3 text-xs font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-50">
                        Send a new link
                      </button>
                    )}
                    <button type="button" disabled={pending} onClick={() => confirm(`Cancel the invite for ${i.email}?`) && run(() => cancelInvite(orgSlug, i.id))} className="h-8 rounded-full px-3 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
                      Cancel invite
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
