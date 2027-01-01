import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { clientIp } from "@/lib/rate-limit"
import { cleanAuditValue, type AuditFields } from "@/lib/audit-values"
import type { PayrollEvent } from "@/lib/payroll/operations"
import { logSandboxEdit } from "@/lib/sandbox-log"

export { changedFields, pickFields, type AuditFields } from "@/lib/audit-values"

// Every action name used in the audit log. The audit log screen offers these as filters.
export const AUDIT_ACTIONS = {
  settingsUpdated: "settings.updated",
  companyUpdated: "company.updated",

  userRoleChanged: "user.role_changed",
  userDeactivated: "user.deactivated",
  userReactivated: "user.reactivated",
  inviteCancelled: "invite.cancelled",

  leaveTypeCreated: "leave_type.created",
  leaveTypeUpdated: "leave_type.updated",
  leaveTypeArchived: "leave_type.archived",
  leaveTypeRestored: "leave_type.restored",
  leaveBalanceAdjusted: "leave_balance.adjusted",
  leaveGranted: "leave.granted",
  lossOfPayAdjusted: "loss_of_pay.adjusted",
  lossOfPayRemoved: "loss_of_pay.removed",
  compOffApproved: "comp_off.approved",

  holidayCreated: "holiday.created",
  holidayUpdated: "holiday.updated",
  holidayDeleted: "holiday.deleted",

  departmentCreated: "department.created",
  departmentUpdated: "department.updated",
  departmentDeleted: "department.deleted",
  locationCreated: "location.created",
  locationUpdated: "location.updated",
  locationDeleted: "location.deleted",

  employeeUpdated: "employee.updated",
  employeeOffboarded: "employee.offboarded",
  employeeRehired: "employee.rehired",
  myDetailsUpdated: "my_details.updated",
  profileRequestSent: "profile_request.sent",
  profileRequestWithdrawn: "profile_request.withdrawn",
  profileRequestApproved: "profile_request.approved",
  profileRequestRejected: "profile_request.rejected",
  paymentViewed: "payment.viewed",
  paymentUpdated: "payment.updated",
  documentUploaded: "document.uploaded",
  documentOpened: "document.opened",
  documentDeleted: "document.deleted",
  formAdded: "form.added",
  formChanged: "form.changed",
  formDeleted: "form.deleted",
  formApproved: "form.approved",
  formRejected: "form.rejected",
  profilePrinted: "profile.printed",
  jobCreated: "job.created",
  jobUpdated: "job.updated",
  jobDeleted: "job.deleted",
  securityReviewSaved: "security_review.saved",
  hrRequestRaised: "hr_request.raised",
  hrRequestAnswered: "hr_request.answered",
  hrRequestFileOpened: "hr_request.file_opened",
  onboardingStarted: "onboarding.started",
  onboardingChanged: "onboarding.changed",
  onboardingRemoved: "onboarding.removed",
  clearanceStarted: "clearance.started",
  allocationSaved: "allocation.saved",
  allocationRemoved: "allocation.removed",
  allocationsImported: "allocation.imported",
  exitInterviewSaved: "exit_interview.saved",
  exitInterviewRemoved: "exit_interview.removed",
  exitInterviewsImported: "exit_interview.imported",
  travelSaved: "travel.saved",
  travelDecided: "travel.decided",
  travelRemoved: "travel.removed",
  clearanceDateChanged: "clearance.date_changed",
  clearanceItemsSaved: "clearance.items_saved",
  clearanceSigned: "clearance.signed",
  clearanceReopened: "clearance.reopened",
  clearanceRemoved: "clearance.removed",
  clearanceSigners: "clearance.signers_changed",
  leaveFileAdded: "leave.file_added",
  leaveFileOpened: "leave.file_opened",
  projectAdded: "project.added",
  projectRequested: "project.requested",
  projectApproved: "project.approved",
  projectRejected: "project.rejected",
  projectClosed: "project.closed",
  projectReopened: "project.reopened",
  feedRemoved: "feed.removed", // HR removed what somebody else wrote
  photoUpdated: "photo.updated",
  photoRemoved: "photo.removed",

  announcementCreated: "announcement.created",
  announcementUpdated: "announcement.updated",
  announcementDeleted: "announcement.deleted",

  exportCreated: "export.created",

  helpdeskCategoryChanged: "helpdesk_category.changed",
  helpdeskFaqChanged: "helpdesk_faq.changed",
  emailTemplateChanged: "email_template.changed",
  onboardingAccessChanged: "onboarding_access.changed",
  sandboxCreated: "sandbox.created",
  sandboxPublished: "sandbox.published",
  sandboxRolledBack: "sandbox.rolled_back",
  sandboxReset: "sandbox.reset",
  sandboxArchived: "sandbox.archived",
} as const

/** Payroll events come from its list of operations, for example "payroll.lockRun" */
export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS] | PayrollEvent

export type AuditEntry = {
  action: AuditAction
  entity: string // the table or concept changed, for example "user" or "leave_type"
  entityId?: string | null
  // Pass only the fields that matter, never a whole record. pickFields() helps.
  before?: AuditFields | null
  after?: AuditFields | null
}

// The address can be forged by the client when no trusted proxy sets it, so treat it as a hint.
async function requestIp(): Promise<string | null> {
  try {
    const ip = await clientIp()
    return ip === "unknown" ? null : ip.slice(0, 64)
  } catch {
    return null // called outside a request, for example from a script
  }
}

/**
 * Writes one audit log row with the transaction client of the change it records,
 * so the change and its log entry succeed or fail together.
 *
 *   await unscopedPrisma.$transaction(async (tx) => {
 *     await tx.user.update(...)
 *     await audit(tx, actor, { action: AUDIT_ACTIONS.userRoleChanged, entity: "user", entityId, before, after })
 *   })
 */
export async function audit(tx: Prisma.TransactionClient, actor: Actor, entry: AuditEntry) {
  await tx.auditLog.create({
    data: {
      orgId: actor.orgId,
      userId: actor.userId,
      action: entry.action,
      entity: entry.entity.slice(0, 60),
      entityId: entry.entityId ?? null,
      before: cleanAuditValue(entry.before),
      after: cleanAuditValue(entry.after),
      ipAddress: await requestIp(),
    },
  })
  // Inside a sandbox the change also goes in the sandbox's history, under the real person's name
  await logSandboxEdit(tx, actor, entry)
}
