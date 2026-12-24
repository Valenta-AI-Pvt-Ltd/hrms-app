import { SHORT_DATE } from "@/lib/display"
import { getDisplay } from "@/lib/preferences"
import Link from "next/link"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { Users, CalendarOff, ClipboardCheck, Briefcase } from "lucide-react"
import { auth } from "@/lib/auth"
import { getOrg } from "@/lib/tenant"
import { requireActor } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { AgentHome } from "@/components/home/agent-home"
import { messagesFor, recentConversations } from "@/lib/agent/conversations"
import { getOrgSettings } from "@/lib/settings"
import { orgHour, orgToday, DAY_MS } from "@/lib/dates"
import { getHomeData } from "@/server/home"
import { attendanceAlertsSoon } from "@/server/attendance-alerts"
import { MyDay, Attention, TodayCelebrations } from "@/components/home/home-blocks"
import { getMySpace } from "@/server/my-space"
import { ProfileCard } from "@/components/home/profile-card"
import { CoverMenu } from "@/components/home/cover-menu"
import {
  ActivitiesTab,
  AttendanceTab,
  DepartmentMembers,
  LeaveTab,
  ProfileTab,
  ReportingTo,
} from "@/components/home/my-space"
import { SPACE_TABS, type SpaceTab } from "@/components/home/space-tab-list"
import { SpaceTabs } from "@/components/home/space-tabs"
import { SpaceMore } from "@/components/home/space-more"
import { HomeCalendar } from "@/components/home/calendar"
import { calendarMonth, monthOf } from "@/server/calendar"
import { Avatar } from "@/components/ui/avatar"

const HR_ROLES = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]

async function dateRange(from: Date, to: Date) {
  const show = await getDisplay()
  const a = show.day(from, SHORT_DATE)
  const b = show.day(to, SHORT_DATE)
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
        employee: { select: { firstName: true, lastName: true, designation: true, user: { select: { image: true } } } },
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
        employee: { select: { firstName: true, lastName: true, user: { select: { image: true } } } },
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
  searchParams: Promise<{ chat?: string; view?: string; tab?: string; day?: string; month?: string; show?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams
  const session = await auth()
  if (!session?.user) redirect("/login")

  const org = await getOrg(orgSlug)
  if (!org) redirect("/login")

  const actor = await requireActor(orgSlug)
  // Tells managers about missed check-ins and check-outs, after the page is sent. Also runs on a schedule.
  after(() => attendanceAlertsSoon(org.id))
  const isHR = HR_ROLES.includes(actor.role)
  const view = sp.view === "dashboard" || sp.view === "calendar" ? sp.view : "overview"
  const { timezone, currency, ai, geofence } = await getOrgSettings(org.id)
  // HR figures and lists, plus the shared Home data (my day, attention, celebrations) for every role
  const [overview, home] = await Promise.all([
    isHR && view === "dashboard" ? loadOverview(org.id, orgToday(timezone)) : Promise.resolve(null),
    getHomeData(actor),
  ])
  const hasCelebrations = !!home.today && (home.today.birthdays.length + home.today.anniversaries.length + home.today.newJoiners.length > 0)
  const showRight = !!overview || hasCelebrations

  // The assistant: on or off for this person, their quick prompts, and their saved chats.
  // ?chat=<id> reopens a conversation after a reload; someone else's id shows a new chat.
  const aiOn = ai.enabled && ai.roles.includes(actor.role)
  const [recentChats, openChat] = aiOn
    ? await Promise.all([
        recentConversations(actor.userId, actor.orgId),
        sp.chat ? messagesFor(sp.chat, actor.userId, actor.orgId) : Promise.resolve(null),
      ])
    : [[], null]

  const show = await getDisplay()
  const hour = orgHour(show.timeZone)
  const greeting =
    hour < 12 ? "Good morning" :
    hour < 17 ? "Good afternoon" :
    "Good evening"

  const firstName = session.user.name?.split(" ")[0] ?? "there"
  const base = `/${orgSlug}`

  const viewTabs = (
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line">
    <nav aria-label="Home views" className="flex gap-1">
      {[
        { id: "overview", label: "Overview", href: base },
        { id: "dashboard", label: "Dashboard", href: `${base}?view=dashboard` },
        { id: "calendar", label: "Calendar", href: `${base}?view=calendar` },
      ].map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={view === t.id ? "page" : undefined}
          className={`relative inline-flex h-10 items-center px-3 text-sm ${view === t.id ? "font-semibold text-ink" : "font-medium text-muted hover:text-ink"}`}
        >
          {t.label}
          {view === t.id && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand" aria-hidden />}
        </Link>
      ))}
    </nav>
    </div>
  )

  if (view === "calendar") {
    const today = orgToday(timezone)
    const data = await calendarMonth(actor, monthOf(sp.month, today), today)
    return (
      <div className="space-y-5">
        {viewTabs}
        <HomeCalendar key={data.month} data={data} base={base} />
      </div>
    )
  }

  const assistant = (heightClass: string) => (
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
      heightClass={heightClass}
    />
  )

  if (view === "overview") {
    const space = actor.employeeId ? await getMySpace(org.id, actor.employeeId, timezone) : null
    const tab: SpaceTab = SPACE_TABS.some((t) => t.id === sp.tab) ? (sp.tab as SpaceTab) : "activities"
    // The same counts as on Activities and on the Approvals page. Late requests are already in the other counts.
    const waiting = home.attention.filter((a) => a.kind.endsWith("_approvals") && a.kind !== "overdue_approvals").reduce((n, a) => n + a.count, 0)
    const dateLine = show.day(orgToday(timezone), { weekday: "long", day: "numeric", month: "long" })

    return (
      <div className="space-y-5 lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col lg:gap-5 lg:space-y-0">
        {viewTabs}
        <div className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
          {/* Cover: plain navy with a light dot texture */}
          <div
            className="relative h-32 flex-shrink-0 rounded-xl bg-ink sm:h-36"
            style={{ backgroundImage: "radial-gradient(rgba(255,255,255,0.09) 1px, transparent 1px)", backgroundSize: "18px 18px" }}
          >
            <div className="absolute right-4 top-4 flex items-start gap-3 sm:right-5">
              <div className="text-right">
                <p className="text-xs font-medium uppercase tracking-wider text-brand-light">{dateLine}</p>
                <p className="mt-0.5 text-sm font-semibold text-white">{org.name}</p>
              </div>
              <CoverMenu base={base} employeeId={actor.employeeId} />
            </div>
          </div>

          <div className="relative grid grid-cols-1 gap-5 px-0 sm:px-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[19rem_minmax(0,1fr)] lg:px-5">
            {/* Left: me, my manager, my department */}
            <div className="-mt-10 space-y-4 pb-1 lg:-mt-[6.5rem] lg:min-h-0 lg:overflow-y-auto lg:pr-1 lg:pt-12 [scrollbar-width:thin]">
              {space ? (
                <>
                  <ProfileCard orgSlug={orgSlug} code={space.me.code} name={space.me.name} image={space.me.image} designation={space.me.designation} today={space.today} geofence={geofence} />
                  <ReportingTo manager={space.manager} base={base} />
                  <DepartmentMembers members={space.members} count={space.memberCount} department={space.me.department} departmentId={space.me.departmentId} base={base} />
                </>
              ) : (
                <div className="rounded-xl border border-line bg-white p-5 text-sm text-muted">
                  Your account is not linked to an employee record, so there is no personal space to show.
                </div>
              )}
            </div>

            {/* Right: tabs */}
            <div className="min-w-0 space-y-4 lg:-mt-8 lg:flex lg:min-h-0 lg:flex-col lg:space-y-0 lg:gap-4">
              <div className="lg:flex-shrink-0"><SpaceTabs active={tab} base={base} waiting={waiting} /></div>
              <div className="space-y-4 pb-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
              {tab === "activities" && (
                <ActivitiesTab
                  greeting={greeting}
                  name={space?.me.name ?? firstName}
                  orgName={org.name}
                  hour={hour}
                  attention={home.attention}
                  space={space}
                  today={home.today}
                  base={base}
                />
              )}
              {tab === "profile" && space && <ProfileTab me={space.me} shift={space.shift} base={base} />}
              {tab === "leave" && space && <LeaveTab balances={space.balances} base={base} />}
              {tab === "attendance" && space && <AttendanceTab week={space.week} shift={space.shift} base={base} />}
              {space && <SpaceMore tab={tab} actor={actor} today={orgToday(timezone)} department={space.me.department} currency={currency} query={sp} />}
              {!space && tab !== "activities" && tab !== "assistant" && <p className="rounded-xl border border-line bg-white p-6 text-sm text-muted">Your account is not linked to an employee record, so there is nothing to show here.</p>}
              {tab === "assistant" && assistant("h-[calc(100dvh-14rem)] min-h-[460px] lg:h-full lg:min-h-0")}
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Figures for the strip. "attention" marks a number that asks HR to act.
  const stats = overview
    ? [
        { label: "Active employees", value: overview.activeCount, href: `${base}/people`, attention: false, icon: Users },
        { label: "Out today", value: overview.outCount, href: `${base}/leave/team?tab=on-leave`, attention: false, icon: CalendarOff },
        { label: "Leave to review", value: overview.pendingCount, href: `${base}/leave/team?tab=requests`, attention: overview.pendingCount > 0, icon: ClipboardCheck },
        { label: "Open jobs", value: overview.openJobs, href: `${base}/recruitment`, attention: false, icon: Briefcase },
      ]
    : []

  const today = show.day(orgToday(timezone), { weekday: "long", day: "numeric", month: "long" })

  return (
    <div className="space-y-5 xl:space-y-0 xl:flex xl:flex-col xl:gap-5 xl:h-[calc(100dvh-6.5rem)]">
      {viewTabs}
      {/* Greeting and actions */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-ink leading-tight">
            {greeting}, {firstName}
          </h1>
          <p className="text-sm text-muted mt-1">
            {today}
            {overview && overview.pendingCount > 0 && (
              <>
                {". "}
                <Link href={`${base}/leave/team?tab=requests`} className="font-semibold text-brand hover:text-brand-dark underline-offset-4 hover:underline">
                  {overview.pendingCount} leave {overview.pendingCount === 1 ? "request needs" : "requests need"} your review
                </Link>
              </>
            )}
          </p>
        </div>
      </div>

      {/* One quiet strip of figures, split by thin lines (2 x 2 on phones) */}
      {stats.length > 0 && (
        <section
          aria-label="Key figures"
          className="grid grid-cols-2 xl:grid-cols-4 rounded-xl border border-line overflow-hidden bg-line gap-px"
        >
          {stats.map(({ label, value, href, attention, icon: Icon }) => (
            <Link
              key={label}
              href={href}
              className="group relative bg-white px-5 py-4 hover:bg-page focus-visible:relative transition-colors"
            >
              <span className={`absolute right-4 top-4 h-9 w-9 rounded-lg flex items-center justify-center ${attention ? "bg-brand text-white" : "bg-brand-tint text-brand"}`} aria-hidden>
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span
                className={`block text-[28px] font-semibold leading-none tabular-nums ${attention ? "text-brand" : "text-ink"}`}
              >
                {value.toLocaleString("en-IN")}
              </span>
              <span className="mt-2 flex items-center gap-1.5 text-sm text-muted group-hover:text-ink">
                {attention && <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />}
                {label}
              </span>
            </Link>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 xl:flex-1 xl:min-h-0">
        <div className="xl:col-span-2 xl:min-h-0">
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
            heightClass="h-[calc(100dvh-9rem)] min-h-[420px] sm:h-[520px] xl:h-full xl:min-h-0"
          />
        </div>

        {/* Today: what needs HR first, then who is out. One panel, two parts. */}
        <div className="flex flex-col gap-5 xl:min-h-0 xl:overflow-y-auto xl:pr-1 [scrollbar-width:thin]">
        <MyDay attendance={home.attendance} snapshot={home.snapshot} timezone={show.timeZone} base={base} />
        <Attention items={home.attention} />
        {showRight && (
          <section aria-labelledby="today-heading" className="rounded-xl border border-line bg-white">
            <h2 id="today-heading" className="px-5 pt-4 pb-3 text-[15px] font-semibold text-ink">Today</h2>

            {overview && (
            <>
            <div className="px-5 pb-1">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-sm font-semibold text-ink">
                  Needs your review
                  {overview.pendingCount > 0 && (
                    <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-white tabular-nums">
                      {overview.pendingCount}
                    </span>
                  )}
                </h3>
                {overview.pendingCount > 3 && (
                  <Link href={`${base}/leave/team?tab=requests`} className="text-sm font-semibold text-brand hover:text-brand-dark">
                    See all
                  </Link>
                )}
              </div>
              {overview.pending.length === 0 ? (
                <p className="py-3 text-sm text-muted">Nothing to review. New leave requests will show here.</p>
              ) : (
                <ul className="mt-1 divide-y divide-line">
                  {overview.pending.slice(0, 3).map((r) => (
                    <li key={r.id} className="flex items-center gap-3 py-3">
                      <Avatar name={`${r.employee.firstName} ${r.employee.lastName}`} image={r.employee.user.image} className="h-9 w-9 text-xs font-bold" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-ink truncate">
                          {r.employee.firstName} {r.employee.lastName}
                        </p>
                        <p className="text-xs text-muted truncate">
                          {r.leaveType.name}, {r.days} {r.days === 1 ? "day" : "days"}, {dateRange(r.fromDate, r.toDate)}
                        </p>
                      </div>
                      <Link
                        href={`${base}/leave/team?tab=requests`}
                        className="h-8 px-3 inline-flex items-center rounded-lg border border-gray-300 text-sm font-semibold text-ink hover:border-brand hover:text-brand flex-shrink-0"
                      >
                        Review
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-2 border-t border-line px-5 pt-4 pb-4">
              <h3 className="text-sm font-semibold text-ink">
                Out today
                {overview.outCount > 0 && (
                  <span className="ml-2 font-normal text-muted tabular-nums">{overview.outCount}</span>
                )}
              </h3>
              {overview.outToday.length === 0 ? (
                <p className="pt-2 text-sm text-muted">Everyone is in today.</p>
              ) : (
                <ul className="mt-2 space-y-2.5">
                  {overview.outToday.slice(0, 3).map((r) => (
                    <li key={r.id} className="flex items-center gap-3">
                      <Avatar name={`${r.employee.firstName} ${r.employee.lastName}`} image={r.employee.user.image} className="h-8 w-8 bg-page text-[11px] font-bold text-ink" />
                      <span className="min-w-0 flex-1 text-sm text-ink truncate">
                        {r.employee.firstName} {r.employee.lastName}
                      </span>
                      <span className="text-xs text-muted whitespace-nowrap">Back after {show.day(r.toDate, SHORT_DATE)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            </>
            )}

            <TodayCelebrations today={home.today} base={base} />
          </section>
        )}
        </div>
      </div>
    </div>
  )

}
