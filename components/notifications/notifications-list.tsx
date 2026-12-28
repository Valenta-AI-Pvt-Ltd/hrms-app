"use client"

import { useDisplay } from "@/components/display-provider"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"
import { Bell, BellOff, Briefcase, CalendarDays, CheckCheck, ChevronRight, Clock3, Fingerprint, Headset, Heart, LifeBuoy, MessageSquare, UserRound } from "lucide-react"
import { cn } from "@/lib/utils"
import { markAllNotificationsRead, markNotificationRead } from "@/server/actions/notifications"

type Item = {
  id: string
  title: string
  body: string
  link: string | null
  type: string
  isRead: boolean
  createdAt: string
}

type Look = { label: string; icon: React.ComponentType<{ className?: string }>; tile: string }
const LOOK: Record<string, Look> = {
  attendance: { label: "Attendance", icon: Fingerprint, tile: "bg-amber-50 text-amber-700" },
  leave: { label: "Leave", icon: CalendarDays, tile: "bg-emerald-50 text-emerald-700" },
  timesheet: { label: "Timesheets", icon: Clock3, tile: "bg-brand-tint text-brand" },
  feedback: { label: "Feedback", icon: Heart, tile: "bg-rose-50 text-rose-700" },
  approval: { label: "Approvals", icon: CheckCheck, tile: "bg-violet-50 text-violet-700" },
  hrdesk: { label: "HR Desk", icon: Headset, tile: "bg-sky-50 text-sky-700" },
  helpdesk: { label: "Help desk", icon: LifeBuoy, tile: "bg-sky-50 text-sky-700" },
  job: { label: "Jobs", icon: Briefcase, tile: "bg-teal-50 text-teal-700" },
  profile: { label: "Profile", icon: UserRound, tile: "bg-gray-100 text-gray-700" },
  feed: { label: "Feeds", icon: MessageSquare, tile: "bg-indigo-50 text-indigo-700" },
}
const OTHER: Look = { label: "General", icon: Bell, tile: "bg-gray-100 text-gray-700" }
const lookOf = (type: string) => LOOK[type] ?? OTHER

// Only links inside this app are followed. "//host" and "https://..." are ignored.
const isInternal = (link: string | null): link is string =>
  !!link && link.startsWith("/") && !link.startsWith("//") && !link.includes("\\")

/** Today, Yesterday or Earlier, by the browser's own calendar. */
function dayGroup(iso: string, now: Date) {
  const d = new Date(iso)
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  if (d.getTime() >= start) return "Today"
  if (d.getTime() >= start - 86_400_000) return "Yesterday"
  return "Earlier"
}

export function NotificationsList({ orgSlug, items }: { orgSlug: string; items: Item[] }) {
  const show = useDisplay()
  const router = useRouter()
  const [pending, start] = useTransition()
  const [only, setOnly] = useState<"all" | "unread">("all")
  const [type, setType] = useState("")
  const unread = items.filter((i) => !i.isRead).length

  const types = useMemo(() => {
    const m = new Map<string, { total: number; unread: number }>()
    for (const i of items) {
      const k = LOOK[i.type] ? i.type : "general"
      const c = m.get(k) ?? { total: 0, unread: 0 }
      c.total++
      if (!i.isRead) c.unread++
      m.set(k, c)
    }
    return [...m.entries()].sort((a, b) => b[1].total - a[1].total)
  }, [items])

  const shown = items.filter((i) => (only === "all" || !i.isRead) && (!type || (LOOK[i.type] ? i.type : "general") === type))
  const groups = useMemo(() => {
    const now = new Date()
    const out: { day: string; list: Item[] }[] = []
    for (const i of shown) {
      const day = dayGroup(i.createdAt, now)
      const g = out.find((x) => x.day === day)
      if (g) g.list.push(i)
      else out.push({ day, list: [i] })
    }
    return out
  }, [shown])

  function readOne(id: string) {
    start(async () => {
      await markNotificationRead(orgSlug, id)
      router.refresh()
    })
  }

  function readAll() {
    start(async () => {
      await markAllNotificationsRead(orgSlug)
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="relative flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden>
            <Bell className="h-6 w-6" />
            {unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold ring-2 ring-page">{unread}</span>}
          </span>
          <div className="min-w-0">
            <p className="text-[13px] text-muted">Inbox</p>
            <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Notifications</h1>
            <p className="mt-0.5 text-[13px] text-muted">{unread ? `${unread} unread · ` : "All caught up · "}{items.length} in total</p>
          </div>
        </div>
        {unread > 0 && (
          <button type="button" onClick={readAll} disabled={pending} className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-full border border-line bg-white px-4 text-sm font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-50 sm:self-auto">
            <CheckCheck className="h-4 w-4" aria-hidden /> Mark all as read
          </button>
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem] xl:items-start">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white p-2.5 sm:p-3" role="group" aria-label="Show">
            {([["all", "All", items.length], ["unread", "Unread", unread]] as const).map(([k, label, n]) => (
              <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(k)} className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition", only === k ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-brand-light")}>
                {label}
                <span className={cn("rounded-full px-1.5 text-xs tabular-nums", only === k ? "bg-white/15 text-white" : "bg-page text-muted")}>{n}</span>
              </button>
            ))}
            {type && (
              <button type="button" onClick={() => setType("")} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-tint px-3.5 text-[13px] font-semibold text-brand hover:bg-brand-tint/70">
                {(LOOK[type] ?? OTHER).label} <span aria-hidden>×</span><span className="sr-only">, show every type</span>
              </button>
            )}
          </div>

          {shown.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden>{items.length ? <CheckCheck className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}</span>
              <p className="mt-3 text-[15px] font-semibold text-ink">{items.length ? "You're all caught up" : "You have no notifications yet"}</p>
              <p className="mt-1 text-sm text-muted">{items.length ? "Nothing here matches. Try All." : "Approvals, replies and reminders will show up here."}</p>
            </div>
          ) : (
            groups.map((g) => (
              <section key={g.day} aria-label={g.day}>
                <h2 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{g.day}</h2>
                <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
                  {g.list.map((n) => {
                    const { icon: Icon, tile, label } = lookOf(n.type)
                    const link = isInternal(n.link)
                    const inner = (
                      <div className="flex items-start gap-3.5 px-4 py-3.5 sm:px-5">
                        <span className={cn("relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl", tile)} aria-hidden>
                          <Icon className="h-5 w-5" />
                          {!n.isRead && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-white" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                            <p className={cn("text-sm", n.isRead ? "font-medium text-ink/80" : "font-semibold text-ink")}>
                              {!n.isRead && <span className="sr-only">Unread: </span>}{n.title}
                            </p>
                            <span className="text-xs text-muted" suppressHydrationWarning>{show.at(n.createdAt)}</span>
                          </div>
                          <p className={cn("mt-0.5 text-[13px] leading-relaxed", n.isRead ? "text-muted" : "text-ink/80")}>{n.body}</p>
                          <span className="mt-1.5 inline-block rounded-full bg-page px-2 py-0.5 text-[11px] font-semibold text-muted">{label}</span>
                        </div>
                        {link && <ChevronRight className="mt-2.5 h-4 w-4 flex-shrink-0 text-muted" aria-hidden />}
                      </div>
                    )
                    const cls = cn("block w-full text-left transition-colors hover:bg-page/60", !n.isRead && "bg-brand-tint/30")
                    return (
                      <li key={n.id}>
                        {link ? (
                          <Link href={n.link!} onClick={() => !n.isRead && readOne(n.id)} className={cls}>{inner}</Link>
                        ) : (
                          <button type="button" onClick={() => !n.isRead && readOne(n.id)} className={cls}>{inner}</button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))
          )}
        </div>

        {types.length > 0 && (
          <aside aria-labelledby="by-type" className="rounded-2xl border border-line bg-white p-4 sm:p-5">
            <h2 id="by-type" className="text-sm font-semibold text-ink">By type</h2>
            <p className="text-xs text-muted">Pick one to see only those</p>
            <ul className="mt-3 space-y-1">
              {types.map(([k, c]) => {
                const { icon: Icon, tile, label } = k === "general" ? OTHER : lookOf(k)
                const on = type === k
                return (
                  <li key={k}>
                    <button type="button" aria-pressed={on} onClick={() => setType(on ? "" : k)} className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition", on ? "bg-brand-tint" : "hover:bg-page")}>
                      <span className={cn("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg", tile)} aria-hidden><Icon className="h-4 w-4" /></span>
                      <span className={cn("min-w-0 flex-1 truncate", on ? "font-semibold text-brand-dark" : "font-medium text-ink")}>{label}</span>
                      {c.unread > 0 && <span className="rounded-full bg-brand px-1.5 text-[11px] font-bold leading-5 text-white">{c.unread}<span className="sr-only"> unread</span></span>}
                      <span className="w-5 text-right text-xs tabular-nums text-muted">{c.total}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </aside>
        )}
      </div>
    </div>
  )
}
