import "server-only"
import type { Prisma } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"

export type PayrollTx = Prisma.TransactionClient

/**
 * The only way to read or write payroll tables. Inside it, the database itself shows only rows of
 * this company, also when a query forgets its orgId. Tables of the rest of the HRMS do not have
 * this protection: always filter those by orgId.
 *
 * Both settings end with the transaction, so they cannot leak to the next user of the connection.
 */
export function withPayroll<T>(orgId: string, work: (tx: PayrollTx) => Promise<T>, options?: { timeout?: number; maxWait?: number }): Promise<T> {
  if (!orgId) throw new Error("withPayroll needs a company")
  return unscopedPrisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.org_id', ${orgId}, true)`
    await tx.$executeRaw`SET LOCAL ROLE payroll_app`
    return work(tx)
  }, options)
}
