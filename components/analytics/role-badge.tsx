import { ROLE_LABELS, type Role } from "@/lib/rbac"

/** "Viewing as HR Manager": the same page shows different things to each role, so say which. */
export function RoleBadge({ role }: { role: string }) {
  return <span className="inline-flex items-center rounded-full bg-brand-tint px-2.5 py-0.5 text-xs font-semibold text-brand">Viewing as {ROLE_LABELS[role as Role] ?? role}</span>
}
