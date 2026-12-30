import { notFound, redirect } from "next/navigation"
import type { Role } from "@prisma/client"
import { closedSandbox, requireActor, isServiceError, type Actor } from "@/lib/access"

// One list for the whole settings area. A later package adds one line to the right group.
// Only add a section here when its page exists: the list never shows sections that are not built.
export type SettingsItem = { label: string; href: string; roles: Role[] }
export type SettingsGroup = { title: "Personal" | "Workspace"; items: SettingsItem[] }

const ALL: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"]
const ADMINS: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]

export const SETTINGS_NAV: SettingsGroup[] = [
  {
    title: "Personal",
    items: [
      { label: "Password and security", href: "/security", roles: ALL },
      { label: "Personal preferences", href: "/preferences", roles: ALL },
    ],
  },
  {
    title: "Workspace",
    items: [
      { label: "Company", href: "/company", roles: ADMINS },
      { label: "Users and roles", href: "/users", roles: ADMINS },
      { label: "Departments and locations", href: "/structure", roles: ADMINS },
      { label: "Leave policy", href: "/leave", roles: ADMINS },
      { label: "Holidays and working week", href: "/holidays", roles: ADMINS },
      { label: "Approvals", href: "/approvals", roles: ADMINS },
      { label: "General", href: "/general", roles: ADMINS },
      { label: "Email templates", href: "/email-templates", roles: ADMINS },
      { label: "Sandbox", href: "/sandbox", roles: ADMINS },
      { label: "API keys", href: "/api-keys", roles: ["SUPER_ADMIN"] },
      // Company, departments, audit log and the rest are added here by later packages.
    ],
  },
]

// The groups and links this role may see. A group with no links is left out.
// Inside a sandbox every test person sees the Sandbox page, whatever role they are testing.
export function visibleGroups(role: string, inSandbox = false) {
  return SETTINGS_NAV.map((g) => ({
    title: g.title,
    items: g.items
      // API keys act on the real company, so a sandbox does not offer them
      .filter((i) => ((i.roles as string[]).includes(role) && !(inSandbox && i.href === "/api-keys")) || (inSandbox && i.href === "/sandbox"))
      .map((i) => ({ label: i.label, href: i.href })),
  })).filter((g) => g.items.length > 0)
}

// Same handling as the workspace layout: a database failure shows the error page,
// a wrong workspace shows "not found", and being signed out goes to login.
export async function getSettingsActor(orgSlug: string): Promise<Actor> {
  try {
    return await requireActor(orgSlug)
  } catch (e) {
    if (isServiceError(e)) throw e
    if (e instanceof Error && e.message === "Not found") notFound()
    redirect((await closedSandbox()) ? "/sandbox-closed" : "/login")
  }
}