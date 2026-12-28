import { DashboardView, FilterBar } from "@/components/people/dashboard"
import { LayoutDashboard } from "lucide-react"
import { AddEmployees } from "@/components/people/add-employees"
import { AgentHome } from "@/components/home/agent-home"
import { getEmployeesDashboard } from "@/server/employees-dashboard"
import { requireActor } from "@/lib/access"
import { auth } from "@/lib/auth"
import { getOrg } from "@/lib/tenant"
import { getOrgSettings } from "@/lib/settings"
import { unscopedPrisma } from "@/lib/prisma"
import { messagesFor, recentConversations } from "@/lib/agent/conversations"
import { notFound } from "next/navigation"

const ADMIN_ROLES = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]

export default async function EmployeesDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ department?: string; location?: string; add?: string; chat?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams

  let actor
  let data
  try {
    actor = await requireActor(orgSlug)
    data = await getEmployeesDashboard(orgSlug, {
      department: sp.department,
      location: sp.location,
    })
  } catch {
    notFound()
  }

  // The same HR assistant as Home: on or off for this person, their quick prompts and saved chats.
  // ?chat=<id> reopens a conversation after a reload; someone else's id shows a new chat.
  const [session, org, { ai }] = await Promise.all([auth(), getOrg(orgSlug), getOrgSettings(actor.orgId)])
  // People who can be picked as the new person's manager: everyone still working here
  const managers = ADMIN_ROLES.includes(actor.role)
    ? (
        await unscopedPrisma.employee.findMany({
          where: { orgId: actor.orgId, status: { not: "SEPARATED" } },
          select: { firstName: true, lastName: true, employeeCode: true, designation: true, user: { select: { email: true } } },
          orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
        })
      ).map((e) => ({ email: e.user.email, label: `${e.firstName} ${e.lastName} (#${e.employeeCode})${e.designation ? `, ${e.designation}` : ""}` }))
    : []
  const aiOn = ai.enabled && ai.roles.includes(actor.role)
  const [recentChats, openChat] = aiOn
    ? await Promise.all([
        recentConversations(actor.userId, actor.orgId),
        sp.chat ? messagesFor(sp.chat, actor.userId, actor.orgId) : Promise.resolve(null),
      ])
    : [[], null]

  const assistant = (
    <AgentHome
      orgName={org?.name ?? ""}
      orgSlug={orgSlug}
      orgId={actor.orgId}
      userName={session?.user?.name ?? session?.user?.email ?? "there"}
      enabled={aiOn}
      prompts={ai.prompts[actor.role as keyof typeof ai.prompts] ?? []}
      recent={recentChats}
      initialConversationId={openChat ? sp.chat! : null}
      initialMessages={openChat ?? []}
      heightClass="h-[480px]"
    />
  )

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden><LayoutDashboard className="h-6 w-6" /></span>
          <div className="min-w-0">
            <p className="text-[13px] text-muted">Employees</p>
            <h1 className="text-xl sm:text-2xl font-semibold text-ink leading-tight">People overview</h1>
            <p className="text-sm text-muted mt-0.5">Headcount, attendance and approvals for your workspace</p>
          </div>
        </div>
        {ADMIN_ROLES.includes(actor.role) && (
          <AddEmployees
            orgSlug={orgSlug}
            departments={data.departments}
            locations={data.locations}
            managers={managers}
            initialOpen={sp.add === "1" ? "add" : null}
          />
        )}
      </div>
      <div className="rounded-2xl border border-line bg-white p-2.5 sm:px-4">
        <FilterBar toolbar departments={data.departments} locations={data.locations} />
      </div>
      <DashboardView data={data} orgSlug={orgSlug} assistant={assistant} />
    </div>
  )
}
