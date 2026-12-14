import Link from "next/link"
import { redirect } from "next/navigation"
import { Users, CalendarOff, ClipboardCheck, Briefcase, UserPlus, Upload, ArrowRight } from "lucide-react"
import { auth } from "@/lib/auth"
import { getOrg } from "@/lib/tenant"
import { requireActor } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { AgentHome } from "@/components/home/agent-home"
import { messagesFor, recentConversations } from "@/lib/agent/conversations"
import { getOrgSettings } from "@/lib/settings"
import { orgHour, orgToday, formatDay, DAY_MS } from "@/lib/dates"

const HR_ROLES = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]

function initials(first: string, last: string) {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase()
}

function dateRange(from: Date, to: Date) {
  const a = formatDay(from)
  const b = formatDay(to)
  return a === b ? a : `${a} – ${b}`
}

/** Company-wide numbers and lists for HR roles. Everything is scoped to this organisation. */
async function loadOverview(orgId: string, today: Date) {
  // "Today" in the workspace's own time zone (leave dates are stored as calendar days)
  const dayStart = today
  const dayEnd = new Date(today.getTime() + DAY_MS - 1)
  const onLeaveToday = {
    orgId,
    status: { in: ["APPROVED", "AUTO_APPROVED"] as ("APPROVED" | "AUTO_APPROVED")[] },
    fromDate: { lte: dayEnd },
    toDate: { gte: dayStart },
  }

  const [activeCount, outCount, outToday, pendingCount, pending, openJobs] = await Promise.all([
    unscopedPrisma.employee.count({ where: { orgId, status: "ACTIVE" } }),
    unscopedPrisma.leaveRequest.count({ where: onLeaveToday }),
    unscopedPrisma.leaveRequest.findMany({
      where: onLeaveToday,
      orderBy: { toDate: "asc" },
      take: 6,
      select: {
        id: true,
        toDate: true,
        employee: { select: { firstName: true, lastName: true, designation: true } },
      },
    }),
    unscopedPrisma.leaveRequest.count({ where: { orgId, status: "PENDING" } }),
    unscopedPrisma.leaveRequest.findMany({
      where: { orgId, status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 5,
      select: {
        id: true,
        fromDate: true,
        toDate: true,
        days: true,
        leaveType: { select: { name: true } },
        employee: { select: { firstName: true, lastName: true } },
      },
    }),
    unscopedPrisma.jobPosting.count({ where: { orgId, status: "OPEN" } }),
  ])

  return { activeCount, outCount, outToday, pendingCount, pending, openJobs }
}

export default async function OrgHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ chat?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams
  const session = await auth()
  if (!session?.user) redirect("/login")

  const org = await getOrg(orgSlug)
  if (!org) redirect("/login")

  const actor = await requireActor(orgSlug)
  const isHR = HR_ROLES.includes(actor.role)
  const { timezone, ai } = await getOrgSettings(org.id)
  const overview = isHR ? await loadOverview(org.id, orgToday(timezone)) : null

  // The assistant: on or off for this person, their quick prompts, and their saved chats.
  // ?chat=<id> reopens a conversation after a reload; someone else's id shows a new chat.
  const aiOn = ai.enabled && ai.roles.includes(actor.role)
  const [recentChats, openChat] = aiOn
    ? await Promise.all([
        recentConversations(actor.userId, actor.orgId),
        sp.chat ? messagesFor(sp.chat, actor.userId, actor.orgId) : Promise.resolve(null),
      ])
    : [[], null]

  const hour = orgHour(timezone)
  const greeting =
    hour < 12 ? "Good morning" :
    hour < 17 ? "Good afternoon" :
    "Good evening"

  const firstName = session.user.name?.split(" ")[0] ?? "there"
  const base = `/${orgSlug}`

  const stats = overview
    ? [
        { label: "Active employees", value: overview.activeCount, icon: Users, href: `${base}/people` },
        { label: "Out today", value: overview.outCount, icon: CalendarOff, href: `${base}/leave` },
        { label: "Pending leave requests", value: overview.pendingCount, icon: ClipboardCheck, href: `${base}/leave` },
        { label: "Open jobs", value: overview.openJobs, icon: Briefcase, href: `${base}/recruitment` },
      ]
    : []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold text-ink leading-tight">
            {greeting}, {firstName}
          </h1>
          <p className="text-[15px] text-muted mt-1">
            {orgToday(timezone).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}
            {overview && overview.pendingCount > 0 && (
              <> · {overview.pendingCount} leave {overview.pendingCount === 1 ? "request needs" : "requests need"} review</>
            )}
          </p>
        </div>
        {isHR && (
          <div className="flex flex-wrap gap-2.5">
            <Link
              href={`${base}/people`}
              className="h-10 px-4 inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-ink hover:bg-page"
            >
              <Upload className="h-4 w-4" aria-hidden /> Add or import employees
            </Link>
            <Link
              href={`${base}/people?add=1`}
              className="h-10 px-4 inline-flex items-center gap-2 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark"
            >
              <UserPlus className="h-4 w-4" aria-hidden /> Add employee
            </Link>
          </div>
        )}
      </div>

      {stats.length > 0 && (
        <section aria-label="Key figures" className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          {stats.map(({ label, value, icon: Icon, href }) => (
            <Link
              key={label}
              href={href}
              className="group bg-white border border-line rounded-2xl p-4 sm:p-5 hover:border-brand transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.08em] text-muted leading-snug">{label}</span>
                <span className="h-9 w-9 rounded-lg bg-brand-tint text-brand flex items-center justify-center flex-shrink-0">
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
              </div>
              <p className="mt-3 text-[26px] sm:text-[32px] font-semibold text-ink leading-none tabular-nums">
                {value.toLocaleString("en-IN")}
              </p>
            </Link>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div className={overview ? "xl:col-span-2" : "xl:col-span-3"}>
          <AgentHome
            orgName={org.name}
            orgSlug={orgSlug}
            orgId={org.id}
            userName={session.user.name ?? session.user.email ?? "there"}
            enabled={aiOn}
            prompts={ai.prompts[actor.role as keyof typeof ai.prompts] ?? []}
            recent={recentChats}
            initialConversationId={openChat ? sp.chat! : null}
            initialMessages={openChat ?? []}
          />
        </div>

        {overview && (
          <div className="space-y-6">
            <section className="bg-white border border-line rounded-2xl">
              <div className="flex items-center justify-between px-5 py-4 border-b border-line">
                <h2 className="text-[15px] font-semibold text-ink">Pending approvals</h2>
                <Link href={`${base}/leave`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-dark">
                  View all <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
              {overview.pending.length === 0 ? (
                <p className="px-5 py-6 text-sm text-muted">Nothing waiting. You&apos;re all caught up.</p>
              ) : (
                <ul>
                  {overview.pending.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 px-5 py-3 border-t border-line first:border-t-0">
                      <span className="h-9 w-9 rounded-full bg-page text-ink text-xs font-bold flex items-center justify-center flex-shrink-0">
                        {initials(r.employee.firstName, r.employee.lastName)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-ink truncate">
                          {r.employee.firstName} {r.employee.lastName}
                        </p>
                        <p className="text-xs text-muted truncate">
                          {r.leaveType.name} · {r.days} {r.days === 1 ? "day" : "days"} · {dateRange(r.fromDate, r.toDate)}
                        </p>
                      </div>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-brand-tint text-brand whitespace-nowrap">
                        Pending
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="bg-white border border-line rounded-2xl">
              <div className="flex items-center justify-between px-5 py-4 border-b border-line">
                <h2 className="text-[15px] font-semibold text-ink">Out today</h2>
                <span className="text-sm text-muted">{overview.outCount}</span>
              </div>
              {overview.outToday.length === 0 ? (
                <p className="px-5 py-6 text-sm text-muted">Everyone is in today.</p>
              ) : (
                <ul>
                  {overview.outToday.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 px-5 py-3 border-t border-line first:border-t-0">
                      <span className="h-9 w-9 rounded-full bg-page text-ink text-xs font-bold flex items-center justify-center flex-shrink-0">
                        {initials(r.employee.firstName, r.employee.lastName)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-ink truncate">
                          {r.employee.firstName} {r.employee.lastName}
                        </p>
                        {r.employee.designation && (
                          <p className="text-xs text-muted truncate">{r.employee.designation}</p>
                        )}
                      </div>
                      <span className="text-xs text-muted whitespace-nowrap">
                        back after {formatDay(r.toDate)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
