import "server-only"
import { createHash } from "node:crypto"
import { after } from "next/server"
import type { PayrollJob, PayrollRun, Prisma } from "@prisma/client"
import { isoDay } from "@/lib/dates"
import { calculate, type Result } from "@/lib/payroll/calculate"
import { monthOf } from "@/lib/payroll/dates"
import { D, text } from "@/lib/payroll/money"
import { unscopedPrisma } from "@/lib/prisma"
import { unpaidDaysFor } from "@/server/loss-of-pay"
import { withPayroll, type PayrollTx } from "@/server/payroll/db"
import { readPeople, type InputCopy, type Problem, type Read } from "@/server/payroll/person-input"
import { paidMonthly } from "@/server/payroll/months"
import { ruleRows } from "@/server/payroll/rules"
import { lock, newId, toDay } from "@/server/payroll/structures"

/**
 * The calculation of a month, in small parts that are stored as jobs. A server may stop at any moment:
 * the time limit of a job frees it, and the next worker does it again. A part is saved as a whole or
 * not at all. Workers start after "Calculate", from an open run page, and from the scheduler.
 */
export const JOB_SIZE = 25
export const TRIES = 3
const LOCK_MS = 2 * 60_000
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex")
const free = (now: Date): Prisma.PayrollJobWhereInput => ({ kind: "CALCULATE", OR: [{ status: "WAITING", OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] }, { status: "RUNNING", lockedUntil: { lt: now } }] })

/** Takes one free job. SKIP LOCKED: two workers never get the same one. */
async function claim(orgId: string): Promise<PayrollJob | null> {
  return withPayroll(orgId, async (tx) => {
    for (;;) {
      const now = new Date(), utc = now.toISOString() // as text: a Date would move with the time zone of the database
      const [next] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM payroll_jobs WHERE "orgId" = ${orgId} AND kind = 'CALCULATE'
          AND ((status = 'WAITING' AND ("lockedUntil" IS NULL OR "lockedUntil" < ${utc}::timestamp)) OR (status = 'RUNNING' AND "lockedUntil" < ${utc}::timestamp))
        ORDER BY "createdAt", id LIMIT 1 FOR UPDATE SKIP LOCKED`
      if (!next) return null
      const job = await tx.payrollJob.findUniqueOrThrow({ where: { id: next.id } })
      if (job.tries < TRIES) return tx.payrollJob.update({ where: { id: job.id }, data: { status: "RUNNING", tries: job.tries + 1, lockedUntil: new Date(+now + LOCK_MS) } })
      // The server stopped each time in the middle of this job
      await tx.payrollJob.update({ where: { id: job.id }, data: { status: "FAILED", error: "STOPPED", finishedAt: now, lockedUntil: null } })
      await finishRun(tx, orgId, job)
    }
  })
}

/** After the last job the run is ready for review, or failed. The lock makes sure that exactly one job is the last. */
async function finishRun(tx: PayrollTx, orgId: string, job: PayrollJob) {
  const runId = job.runId!
  await lock(tx, `payroll-run:${runId}`)
  const left = await tx.payrollJob.groupBy({ by: ["status"], where: { orgId, runId }, _count: true })
  if (left.some((j) => j.status === "WAITING" || j.status === "RUNNING")) return
  const run = await tx.payrollRun.findFirst({ where: { id: runId, orgId, status: "CALCULATING" } })
  if (!run) return
  const status = left.some((j) => j.status === "FAILED") ? "FAILED" : "REVIEW", revision = run.revision + 1
  const inputs = await tx.$queryRaw<{ h: string }[]>`SELECT "employeeId" || ':' || ("inputCopy"->>'hash') AS h FROM payroll_run_employees WHERE "runId" = ${runId} ORDER BY "employeeId"`
  await tx.payrollRun.update({ where: { id: runId }, data: { status, revision, inputHash: hash(inputs.map((i) => i.h)) } })
  await tx.payrollRunEvent.create({ data: { orgId, runId, fromStatus: "CALCULATING", toStatus: status, revision, byId: job.createdById } })
}

/** The result of one person, and everything that is wrong with it. */
function result(p: Read, rules: Awaited<ReturnType<typeof ruleRows>>, changePct: Prisma.Decimal): { r: Result | null; issues: Problem[] } {
  if (p.stopped) return { r: null, issues: [{ level: "WARNING", code: "STOPPED", message: "Payroll is stopped for this person, so there is no salary in this month" }] }
  try {
    const r = calculate(p.input, rules), issues = [...r.issues, ...p.problems]
    if (r.ok && p.netBefore && D(p.netBefore).gt(0)) {
      const pct = r.net.minus(p.netBefore).times(100).div(p.netBefore)
      if (pct.abs().gt(changePct)) issues.push({ level: "WARNING", code: "NET_CHANGED", message: `The net salary changed by ${pct.gt(0) ? "+" : ""}${pct.toFixed(1)}% against last month` })
    }
    return { r, issues }
  } catch (e) {
    // One person must not stop the others
    console.error("[payroll] calculation", e instanceof Error ? e.name : "error")
    return { r: null, issues: [{ level: "BLOCKING", code: "CALCULATION_ERROR", message: "The salary could not be calculated. Tell your system administrator" }] }
  }
}

/** The lines of a result as they are stored, and the fingerprints that show a change. */
function stored(p: Read, r: Result) {
  const own = r.lines.map((l, position) => ({ componentCode: l.code, name: l.name, kind: l.kind, amount: text(l.amount), forMonth: toDay(l.forMonth), trace: l.trace as Prisma.InputJsonObject, ruleId: l.ruleId ?? null, inputId: l.inputId ?? null, ...(l.loanInstalmentId ? { loanInstalmentId: l.loanInstalmentId } : {}), position }))
  return { own, inputHash: hash([p.person.joined, p.input]), resultHash: r.ok ? hash(own) : null }
}

/** Calculates everybody again without saving, and names the people whose result would be another one. */
export async function changedPeople(tx: PayrollTx, run: PayrollRun, month: string, days: Awaited<ReturnType<typeof unpaidDaysFor>>): Promise<string[]> {
  const orgId = run.orgId, rules = await ruleRows(tx, orgId)
  const old = new Map((await tx.$queryRaw<{ id: string; name: string; input: string; result: string | null }[]>`
    SELECT "employeeId" AS id, "inputCopy"->'person'->>'name' AS name, "inputCopy"->>'hash' AS input, "resultHash" AS result FROM payroll_run_employees WHERE "orgId" = ${orgId} AND "runId" = ${run.id}`).map((o) => [o.id, o]))
  const settle = run.type === "SETTLEMENT", ids = settle ? [...old.keys()] : (await tx.employee.findMany({ where: { orgId, ...paidMonthly(month) }, select: { id: true }, orderBy: { id: "asc" } })).map((e) => e.id)
  const changed: string[] = []
  for (let i = 0; i < ids.length; i += 200) {
    for (const p of await readPeople(tx, orgId, { id: run.periodId, month }, ids.slice(i, i + 200), days, false, settle)) {
      const before = old.get(p.employeeId), { r } = result(p, rules, D(0)), now = r && stored(p, r)
      old.delete(p.employeeId)
      if (before?.input !== now?.inputHash || (before?.result ?? null) !== (now?.resultHash ?? null)) changed.push(p.person.name)
    }
  }
  return [...changed, ...[...old.values()].map((o) => o.name)] // the rest is no longer paid in this month
}

async function calculatePart(orgId: string, job: PayrollJob) {
  const runId = job.runId!, { employeeIds } = job.payload as { employeeIds: string[] }
  const run = await withPayroll(orgId, (tx) => tx.payrollRun.findFirstOrThrow({ where: { id: runId, orgId }, include: { period: true } }))
  const period = { id: run.periodId, month: monthOf(isoDay(run.period.month)) }
  const days = await unpaidDaysFor(orgId, period.month, employeeIds)
  await withPayroll(orgId, async (tx) => {
    // A worker that was too slow may have lost this job to another one
    const mine = await tx.$queryRaw<unknown[]>`SELECT 1 FROM payroll_jobs WHERE id = ${job.id} AND status = 'RUNNING' AND tries = ${job.tries} FOR UPDATE`
    if (!mine.length) return
    await storePeople(tx, orgId, runId, employeeIds, await readPeople(tx, orgId, period, employeeIds, days))
    await tx.payrollJob.update({ where: { id: job.id }, data: { status: "DONE", finishedAt: new Date(), lockedUntil: null, error: null } })
    await finishRun(tx, orgId, job)
  }, { timeout: 60_000, maxWait: 10_000 })
}

/** Calculates these people and replaces their stored results. */
export async function storePeople(tx: PayrollTx, orgId: string, runId: string, employeeIds: string[], people: Read[]) {
  const rules = await ruleRows(tx, orgId)
  const changePct = (await tx.payrollSetting.findUnique({ where: { orgId } }))?.changeWarningPct ?? D(10)
  const where = { orgId, runId, employeeId: { in: employeeIds } }
  const accepted = await tx.payrollRunIssue.findMany({ where: { ...where, acceptedById: { not: null } } })
  await tx.payrollRunIssue.deleteMany({ where })
  await tx.payrollRunEmployee.deleteMany({ where }) // its lines go with it
  const now = new Date(), rows: Prisma.PayrollRunEmployeeCreateManyInput[] = [], lines: Prisma.PayrollRunLineCreateManyInput[] = [], issues: Prisma.PayrollRunIssueCreateManyInput[] = []
  for (const p of people) {
    const { r, issues: found } = result(p, rules, changePct), id = newId()
    for (const i of found) {
      // The same warning again: the reason that somebody gave still counts
      const old = accepted.find((a) => a.employeeId === p.employeeId && a.code === i.code && a.message === i.message)
      issues.push({ orgId, runId, employeeId: p.employeeId, ...i, ...(old ? { acceptedById: old.acceptedById, acceptReason: old.acceptReason, acceptedAt: old.acceptedAt } : {}) })
    }
    if (!r) continue
    const { own, inputHash, resultHash } = stored(p, r), copy: InputCopy = { hash: inputHash, person: p.person, input: p.input }
    rows.push({
      id, orgId, runId, employeeId: p.employeeId, inputCopy: JSON.parse(JSON.stringify(copy)), daysInMonth: r.daysInMonth, paidDays: r.paidDays, unpaidDays: r.unpaidDays,
      gross: text(r.gross), deductions: text(r.deductions), reimbursements: text(r.reimbursements), net: text(r.net), employerCost: text(r.employerCost),
      resultHash, calculatedAt: now,
    })
    lines.push(...own.map((l) => ({ ...l, orgId, runEmployeeId: id })))
  }
  await tx.payrollRunEmployee.createMany({ data: rows })
  await tx.payrollRunLine.createMany({ data: lines })
  await tx.payrollRunIssue.createMany({ data: issues })
}

async function failed(orgId: string, job: PayrollJob, e: unknown) {
  // The kind of error only: a database message can contain names and amounts
  const code = (e as { code?: unknown })?.code, error = typeof code === "string" ? code : e instanceof Error ? e.name : "error"
  console.error(`[payroll] job ${job.id} run ${job.runId} try ${job.tries}`, error)
  await withPayroll(orgId, async (tx) => {
    const again = job.tries < TRIES
    const { count } = await tx.payrollJob.updateMany({
      where: { id: job.id, orgId, status: "RUNNING", tries: job.tries },
      data: again ? { status: "WAITING", error, lockedUntil: new Date(Date.now() + job.tries * 5000) } : { status: "FAILED", error, lockedUntil: null, finishedAt: new Date() },
    })
    if (count && !again) await finishRun(tx, orgId, job)
  })
}

/** Does the free jobs of one company until none is left or the time is over. */
export async function work(orgId: string, until: number): Promise<number> {
  let done = 0
  while (Date.now() < until) {
    const job = await claim(orgId)
    if (!job) break
    try { await calculatePart(orgId, job); done++ } catch (e) { await failed(orgId, job, e) }
  }
  return done
}

const SECONDS = 45 // less than maxDuration of the page and the routes, so the last job can end
/** Starts a worker after the response. */
export const workSoon = (orgId: string) => after(() => work(orgId, Date.now() + SECONDS * 1000).catch((e) => console.error("[payroll] worker", e instanceof Error ? e.name : "error")))

/** True when jobs wait and nobody works on them: the server was stopped, or its time was over. */
export async function needsWorker(tx: PayrollTx, orgId: string, runId: string) {
  const now = new Date()
  return !(await tx.payrollJob.count({ where: { orgId, runId, status: "RUNNING", lockedUntil: { gte: now } } })) && !!(await tx.payrollJob.count({ where: { orgId, runId, ...free(now) } }))
}

/** For the scheduler: every company, also sandboxes, because a calculation there has no effect outside. */
export async function workForAll(until = Date.now() + SECONDS * 1000) {
  const orgs = await unscopedPrisma.organization.findMany({ select: { id: true } })
  let jobs = 0
  for (const o of orgs) {
    if (Date.now() >= until) break
    try { jobs += await work(o.id, until) } catch (e) { console.error("[payroll] worker", e instanceof Error ? e.name : "error") }
  }
  return { jobs }
}
