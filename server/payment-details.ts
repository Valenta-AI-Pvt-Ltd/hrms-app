import "server-only"
import type { Prisma } from "@prisma/client"
import { UserError } from "@/lib/employee-edit"
import { applyPayment, maskPayment, paymentChanges, type Payment } from "@/lib/payment-fields"
import { seal, SecretBoxError, secretBoxReady, unseal } from "@/lib/secret-box"

type Db = Prisma.TransactionClient
type Kind = "saved" | "request"

const NOT_READY = "Bank and ID details are not set up on this server yet. Ask your administrator."
const UNREADABLE = "The saved bank and ID details could not be opened. Ask your administrator."

// Different for the saved details and for a waiting request, so one cannot be put in the other's place
const context = (kind: Kind, orgId: string, employeeId: string) => `payment:${kind}:${orgId}:${employeeId}`

export function sealPayment(kind: Kind, orgId: string, employeeId: string, p: Payment): string {
  if (!secretBoxReady()) throw new UserError(NOT_READY)
  return seal(JSON.stringify(p), context(kind, orgId, employeeId))
}

export function openPayment(kind: Kind, orgId: string, employeeId: string, sealed: string | null | undefined): Payment {
  if (!sealed) return {}
  try {
    return JSON.parse(unseal(sealed, context(kind, orgId, employeeId))) as Payment
  } catch (e) {
    if (!(e instanceof SecretBoxError)) throw e
    console.error("[payment]", e.message) // never the value
    throw new UserError(secretBoxReady() ? UNREADABLE : NOT_READY)
  }
}

/** Every number in full. Callers must check who is asking and write the audit log. */
export async function readPayment(db: Db, orgId: string, employeeId: string): Promise<Payment> {
  const row = await db.employeePayment.findFirst({ where: { orgId, employeeId }, select: { sealed: true } })
  return openPayment("saved", orgId, employeeId, row?.sealed)
}

/** For pages: last 4 only, and a message instead of an error page when it cannot be read. */
export async function maskedPayment(
  db: Db,
  orgId: string,
  employeeId: string,
  request?: string | null // a waiting request to show on top
): Promise<{ values: Payment; problem: string | null }> {
  if (!secretBoxReady()) return { values: {}, problem: NOT_READY }
  try {
    const saved = await readPayment(db, orgId, employeeId)
    return { values: maskPayment(applyPayment(saved, openPayment("request", orgId, employeeId, request))), problem: null }
  } catch (e) {
    if (e instanceof UserError) return { values: {}, problem: e.message }
    throw e
  }
}

/** Saves inside the caller's transaction and returns the keys that changed. */
export async function savePayment(tx: Db, orgId: string, employeeId: string, sent: Payment): Promise<string[]> {
  if (!Object.keys(sent).length) return []
  // All details are in one encrypted text, so two people saving at once must wait for each other
  await tx.$queryRaw`SELECT id FROM employees WHERE id = ${employeeId} AND "orgId" = ${orgId} FOR UPDATE`
  const current = await readPayment(tx, orgId, employeeId)
  const r = paymentChanges(current, sent)
  if (!r.ok) throw new UserError(r.message)
  const changed = Object.keys(r.value)
  if (!changed.length) return []
  const sealed = sealPayment("saved", orgId, employeeId, applyPayment(current, r.value))
  await tx.employeePayment.upsert({ where: { employeeId }, create: { orgId, employeeId, sealed }, update: { sealed } })
  return changed
}
