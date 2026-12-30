export type Role = "SUPER_ADMIN" | "HR_ADMIN" | "HR_MANAGER" | "MANAGER" | "EMPLOYEE"

// The names with dots belong to Analytics and Forecasting, the only modules that check permissions through
// hasPermission(). They say what kind of data; server/analytics/scope.ts says whose.
// Nobody but a Super Admin has analytics.payroll.view and forecasting.payroll.view.
const PERMISSIONS: Record<Role, string[]> = {
  SUPER_ADMIN: ["*"],
  HR_ADMIN: [
    "employee:read", "employee:write",
    "leave:read", "leave:approve", "leave:write",
    "attendance:read", "attendance:write",
    "timesheet:read", "timesheet:approve",
    "recruitment:read", "recruitment:write",
    "performance:read", "performance:write",
    "compensation:read", "compensation:write",
    "analytics:read", "analytics:manage",
    "documents:read", "documents:write",
    "helpdesk:read", "helpdesk:manage",
    "admin:access", "admin:users",
    "analytics.view", "analytics.workforce.view", "analytics.attendance.view", "analytics.leave.view", "analytics.performance.view", "analytics.export", "analytics.personal.view",
    "forecasting.view", "forecasting.workforce.view", "forecasting.attendance.view", "forecasting.leave.view", "forecasting.history.view",
    "analytics.recruitment.view", "analytics.sensitive.view", "forecasting.attrition.view", "forecasting.recruitment.view", "forecasting.model_performance.view", "forecasting.scenario.run",
    "analytics.configure", "forecasting.run",
  ],
  HR_MANAGER: [
    "employee:read", "employee:write",
    "leave:read", "leave:approve",
    "attendance:read",
    "timesheet:read", "timesheet:approve",
    "recruitment:read", "recruitment:write",
    "performance:read", "performance:write",
    "analytics:read",
    "documents:read",
    "helpdesk:read", "helpdesk:manage",
    "analytics.view", "analytics.workforce.view", "analytics.attendance.view", "analytics.leave.view", "analytics.performance.view", "analytics.export", "analytics.personal.view",
    "forecasting.view", "forecasting.workforce.view", "forecasting.attendance.view", "forecasting.leave.view", "forecasting.history.view",
    "analytics.recruitment.view", "analytics.sensitive.view", "forecasting.attrition.view", "forecasting.recruitment.view", "forecasting.model_performance.view", "forecasting.scenario.run",
  ],
  MANAGER: [
    "employee:read",
    "leave:read", "leave:approve",
    "attendance:read",
    "timesheet:read", "timesheet:approve",
    "performance:read", "performance:write",
    "recruitment:read",
    "helpdesk:read",
    "documents:read",
    "analytics.view", "analytics.workforce.view", "analytics.attendance.view", "analytics.leave.view", "analytics.performance.view", "analytics.export", "analytics.personal.view",
    "forecasting.view", "forecasting.workforce.view", "forecasting.attendance.view", "forecasting.leave.view", "forecasting.history.view",
  ],
  EMPLOYEE: [
    "employee:read",
    "leave:read",
    "attendance:read",
    "timesheet:read",
    "performance:read",
    "helpdesk:read",
    "documents:read",
    "analytics.personal.view",
  ],
}

export function hasPermission(role: Role | string, permission: string): boolean {
  const perms = PERMISSIONS[role as Role] ?? []
  return perms.includes("*") || perms.includes(permission)
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  HR_ADMIN: "HR Admin",
  HR_MANAGER: "HR Manager",
  MANAGER: "Manager",
  EMPLOYEE: "Employee",
}

export const ROLE_COLORS: Record<Role, string> = {
  SUPER_ADMIN: "bg-purple-100 text-purple-800",
  HR_ADMIN: "bg-blue-100 text-blue-800",
  HR_MANAGER: "bg-cyan-100 text-cyan-800",
  MANAGER: "bg-emerald-100 text-emerald-800",
  EMPLOYEE: "bg-gray-100 text-gray-700",
}
