import { unscopedPrisma } from "@/lib/prisma"

export type WorkAs = "office" | "wfh"

/**
 * Where someone works on a day, decided by the backend:
 * an approved work-from-home request for that day, or a Remote work mode, means home;
 * anything else means the office.
 */
export async function workAsOn(orgId: string, employeeId: string, date: Date): Promise<WorkAs> {
  const [request, employee] = await Promise.all([
    unscopedPrisma.wfhRequest.findFirst({
      where: { orgId, employeeId, status: { in: ["APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: date }, toDate: { gte: date } },
      select: { id: true },
    }),
    unscopedPrisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { workMode: true } }),
  ])
  if (request) return "wfh"
  return employee?.workMode?.trim().toLowerCase() === "remote" ? "wfh" : "office"
}
