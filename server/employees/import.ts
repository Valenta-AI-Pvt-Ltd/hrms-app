import "server-only"
import { z } from "zod"
import { unscopedPrisma } from "@/lib/prisma"
import { seatUsage } from "@/lib/seats"
import type { EmploymentType, Prisma } from "@prisma/client"

/*
 * Adding many employees at once: the rules, the checks and the save. Used by the Import employees page and by
 * the bulk API, so both accept and refuse exactly the same rows. The caller checks who is asking.
 */

export const MAX_ROWS = 500
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 }

export type NewEmployee = {
  firstName: string
  lastName: string
  email: string
  designation: string
  department: string
  location: string
  managerEmail: string // the manager's email OR employee ID (for example "Sonu Goyal 2004")
  employmentType: string
  joinDate: string
  dateOfBirth: string
  phone: string
  employeeCode?: string
  gender?: string
  grade?: string
  employeeRole?: string
  companyName?: string
  workMode?: string
  workLocation?: string
  shiftTimings?: string
  serviceLine?: string
  serviceRegion?: string
  personalEmail?: string
  maritalStatus?: string
  aboutMe?: string
}

export type BatchResult = {
  ok: boolean
  message?: string
  okRows: number
  errors: { row: number; message: string }[]
}

// The longest text each field may hold
const LIMITS: Record<keyof NewEmployee, number> = {
  firstName: 80, lastName: 80, email: 254, designation: 120, department: 120, location: 120,
  managerEmail: 120, employmentType: 40, joinDate: 20, dateOfBirth: 20, phone: 40,
  employeeCode: 40, gender: 20, grade: 40, employeeRole: 80, companyName: 120, workMode: 40,
  workLocation: 120, shiftTimings: 60, serviceLine: 120, serviceRegion: 120, personalEmail: 254,
  maritalStatus: 40, aboutMe: 10000,
}

const TYPE_MAP: Record<string, EmploymentType> = {
  fulltime: "FULL_TIME",
  permanent: "FULL_TIME",
  direct: "FULL_TIME",
  regular: "FULL_TIME",
  parttime: "PART_TIME",
  contract: "CONTRACT",
  oncontract: "CONTRACT",
  contractor: "CONTRACT",
  contractual: "CONTRACT",
  intern: "INTERN",
  consultant: "CONSULTANT",
}
const typeKey = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "")
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase()

// An error whose message is safe and useful to show to the user
export class ImportError extends Error {}

function parseDate(s: string): Date | null {
  const v = s.trim()
  if (!v) return null
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (m) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
    return isNaN(d.getTime()) ? null : d
  }
  m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(v)
  if (m && MONTHS[m[2].toLowerCase()] !== undefined) {
    const d = new Date(Date.UTC(+m[3], MONTHS[m[2].toLowerCase()], +m[1]))
    return isNaN(d.getTime()) ? null : d
  }
  return null
}

// Turns whatever arrived into a row of plain text, or says why it cannot
const rowShape = z.record(z.string(), z.unknown())

function readRow(input: unknown): { row: NewEmployee } | { error: string } {
  const obj = rowShape.safeParse(input)
  if (!obj.success) return { error: "This row is not valid" }
  const out: Record<string, string> = {}
  for (const key of Object.keys(LIMITS) as (keyof NewEmployee)[]) {
    let v = obj.data[key]
    if (v === null || v === undefined) v = ""
    if (typeof v === "number") v = String(v)
    const parsed = z.string().max(LIMITS[key]).safeParse(v)
    if (!parsed.success) return { error: `${key} is too long or is not text` }
    out[key] = parsed.data
  }
  return { row: out as unknown as NewEmployee }
}

function clean(r: NewEmployee) {
  const t = (s?: string) => (s ?? "").trim()
  const o = (s?: string) => (t(s) ? t(s) : null)
  return {
    firstName: t(r.firstName),
    lastName: t(r.lastName),
    email: t(r.email).toLowerCase(),
    designation: t(r.designation),
    department: t(r.department),
    location: t(r.location),
    managerRef: t(r.managerEmail),
    employmentType: t(r.employmentType),
    joinDate: t(r.joinDate),
    dateOfBirth: t(r.dateOfBirth),
    phone: t(r.phone),
    employeeCode: t(r.employeeCode),
    gender: o(r.gender),
    grade: o(r.grade),
    employeeRole: o(r.employeeRole),
    companyName: o(r.companyName),
    workMode: o(r.workMode),
    workLocation: o(r.workLocation),
    shiftTimings: o(r.shiftTimings),
    serviceLine: o(r.serviceLine),
    serviceRegion: o(r.serviceRegion),
    personalEmail: t(r.personalEmail) ? t(r.personalEmail).toLowerCase() : null,
    maritalStatus: o(r.maritalStatus),
    aboutMe: t(r.aboutMe) ? t(r.aboutMe).slice(0, 2000) : null,
  }
}

type Clean = ReturnType<typeof clean>

function check(r: Clean): string | null {
  const required: [string, string][] = [
    ["First name", r.firstName],
    ["Last name", r.lastName],
    ["Email", r.email],
    ["Designation", r.designation],
    ["Department", r.department],
    ["Location", r.location],
    ["Join date", r.joinDate],
  ]
  for (const [label, v] of required) if (!v) return `${label} is required`

  if (!EMAIL_RE.test(r.email)) return "Email is not valid"
  if (r.personalEmail && !EMAIL_RE.test(r.personalEmail)) return "Personal email is not valid"
  if (r.managerRef && r.managerRef.toLowerCase() === r.email) return "A person cannot be their own manager"
  if (r.employmentType && !TYPE_MAP[typeKey(r.employmentType)])
    return `Employment type "${r.employmentType}" is not recognised`
  if (r.phone) {
    const digits = r.phone.replace(/\D/g, "")
    if (digits.length < 7 || digits.length > 15) return "Phone must have 7 to 15 digits"
  }
  if (!parseDate(r.joinDate)) return "Join date must be YYYY-MM-DD or DD-Mon-YYYY"
  if (r.dateOfBirth && !parseDate(r.dateOfBirth)) return "Date of birth must be YYYY-MM-DD or DD-Mon-YYYY"
  return null
}

type Mgr = { found: boolean; empId: string | null; batchKey: string | null }
type Accepted = { rowNo: number; r: Clean; code: string; mgr: Mgr }

export async function importRows(orgId: string, input: unknown[], dryRun: boolean): Promise<BatchResult> {

  // One query each for the whole batch, instead of one per row
  const [people, userRows, seats] = await Promise.all([
    unscopedPrisma.employee.findMany({
      where: { orgId },
      select: { id: true, employeeCode: true, user: { select: { email: true } } },
    }),
    unscopedPrisma.user.findMany({ where: { orgId }, select: { email: true } }),
    seatUsage(unscopedPrisma, orgId),
  ])

  const emailTaken = new Set<string>(userRows.map((u) => u.email.toLowerCase()))
  const codeToId = new Map<string, string>(people.map((p) => [norm(p.employeeCode), p.id]))
  const emailToEmp = new Map<string, string>(people.map((p) => [p.user.email.toLowerCase(), p.id]))

  let nextNo =
    people.reduce((max, p) => {
      const m = /^EMP(\d+)$/i.exec(p.employeeCode)
      return m ? Math.max(max, parseInt(m[1], 10)) : max
    }, 0) + 1
  let seatsLeft = seats.left

  const seen = new Set<string>() // emails accepted earlier in this batch
  const batchCodes = new Set<string>() // employee IDs accepted earlier in this batch
  const errors: BatchResult["errors"] = []
  const accepted: Accepted[] = []

  // Finds a manager from an email, or from text that ends in an employee ID
  function findManager(ref: string): Mgr {
    if (!ref) return { found: true, empId: null, batchKey: null }

    if (ref.includes("@")) {
      const e = ref.toLowerCase()
      const id = emailToEmp.get(e)
      if (id) return { found: true, empId: id, batchKey: null }
      if (seen.has(e)) return { found: true, empId: null, batchKey: `email:${e}` }
      return { found: false, empId: null, batchKey: null }
    }

    const t = norm(ref)
    const matches = (k: string) => {
      if (!t.endsWith(k)) return false
      const before = t[t.length - k.length - 1]
      return before === undefined || !/[a-z0-9]/.test(before)
    }
    let bestKey = ""
    let bestExisting = false
    for (const k of codeToId.keys()) {
      if (matches(k) && k.length > bestKey.length) { bestKey = k; bestExisting = true }
    }
    for (const k of batchCodes) {
      if (matches(k) && k.length > bestKey.length) { bestKey = k; bestExisting = false }
    }
    if (!bestKey) return { found: false, empId: null, batchKey: null }
    return bestExisting
      ? { found: true, empId: codeToId.get(bestKey) ?? null, batchKey: null }
      : { found: true, empId: null, batchKey: `code:${bestKey}` }
  }

  for (let i = 0; i < input.length; i++) {
    const rowNo = i + 2 // row 1 of the sheet is the header
    const parsed = readRow(input[i])
    if ("error" in parsed) {
      errors.push({ row: rowNo, message: parsed.error })
      continue
    }
    const r = clean(parsed.row)
    if (!r.firstName && !r.lastName && !r.email) continue // blank row
    const fail = (message: string) => errors.push({ row: rowNo, message })

    const problem = check(r)
    if (problem) { fail(problem); continue }
    if (seen.has(r.email)) { fail("Email appears twice in this file"); continue }
    if (emailTaken.has(r.email)) { fail("Email already exists in this workspace"); continue }
    if (seatsLeft <= 0) { fail("Seat limit reached for this plan"); continue }

    const codeKey = r.employeeCode ? norm(r.employeeCode) : ""
    if (codeKey && (codeToId.has(codeKey) || batchCodes.has(codeKey))) {
      fail(`Employee ID "${r.employeeCode}" already exists`)
      continue
    }

    const mgr = findManager(r.managerRef)
    if (!mgr.found) { fail(`Manager "${r.managerRef}" not found`); continue }

    let code = r.employeeCode
    if (!code) {
      const taken = (n: number) => {
        const k = `emp${String(n).padStart(4, "0")}`
        return codeToId.has(k) || batchCodes.has(k)
      }
      while (taken(nextNo)) nextNo++
      code = `EMP${String(nextNo).padStart(4, "0")}`
      nextNo++
    }

    seen.add(r.email)
    batchCodes.add(norm(code))
    seatsLeft--
    accepted.push({ rowNo, r, code, mgr })
  }

  // A dry run stops here: nothing is saved
  if (dryRun || accepted.length === 0) return { ok: true, okRows: accepted.length, errors }

  let created = 0
  try {
    created = await unscopedPrisma.$transaction(
      async (tx) => {
        // Only one import per workspace runs this part at a time
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${orgId}))`

        // Count seats and look for duplicates again, now that nobody else can change them
        const allowed = (await seatUsage(tx, orgId)).left

        let rows = accepted
        if (rows.length > allowed) {
          rows.slice(allowed).forEach((a) => errors.push({ row: a.rowNo, message: "Seat limit reached for this plan" }))
          rows = rows.slice(0, allowed)
        }

        const dupUsers = await tx.user.findMany({
          where: { orgId, email: { in: rows.map((a) => a.r.email) } },
          select: { email: true },
        })
        const dupCodes = await tx.employee.findMany({
          where: { orgId, employeeCode: { in: rows.map((a) => a.code) } },
          select: { employeeCode: true },
        })
        const dupEmail = new Set(dupUsers.map((u) => u.email.toLowerCase()))
        const dupCode = new Set(dupCodes.map((c) => norm(c.employeeCode)))
        rows = rows.filter((a) => {
          if (dupEmail.has(a.r.email)) {
            errors.push({ row: a.rowNo, message: "Email already exists in this workspace" })
            return false
          }
          if (dupCode.has(norm(a.code))) {
            errors.push({ row: a.rowNo, message: `Employee ID "${a.code}" already exists` })
            return false
          }
          return true
        })
        if (rows.length === 0) return 0

        // Departments and locations: create the ones that are missing
        const depts = await tx.department.findMany({ where: { orgId }, select: { id: true, name: true, code: true } })
        const locs = await tx.location.findMany({ where: { orgId }, select: { id: true, name: true } })
        const deptByName = new Map<string, string>(depts.map((d) => [d.name.toLowerCase(), d.id]))
        const deptCodes = new Set<string>(depts.map((d) => d.code))
        const locByName = new Map<string, string>(locs.map((l) => [l.name.toLowerCase(), l.id]))

        for (const a of rows) {
          const dk = a.r.department.toLowerCase()
          if (!deptByName.has(dk)) {
            const base = a.r.department.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase() || "DEPT"
            let code = base
            let n = 1
            while (deptCodes.has(code)) code = base + ++n
            deptCodes.add(code)
            const d = await tx.department.create({ data: { orgId, name: a.r.department, code } })
            deptByName.set(dk, d.id)
          }
          const lk = a.r.location.toLowerCase()
          if (!locByName.has(lk)) {
            const l = await tx.location.create({ data: { orgId, name: a.r.location, city: a.r.location } })
            locByName.set(lk, l.id)
          }
        }

        // Logins first, then the employee records
        await tx.user.createMany({
          data: rows.map((a) => ({
            orgId,
            email: a.r.email,
            name: `${a.r.firstName} ${a.r.lastName}`,
            role: "EMPLOYEE" as const,
          })),
        })
        const newUsers = await tx.user.findMany({
          where: { orgId, email: { in: rows.map((a) => a.r.email) } },
          select: { id: true, email: true },
        })
        const userIdByEmail = new Map<string, string>(newUsers.map((u) => [u.email.toLowerCase(), u.id]))

        const data: Prisma.EmployeeCreateManyInput[] = []
        for (const a of rows) {
          const userId = userIdByEmail.get(a.r.email)
          if (!userId) throw new Error("A login was not created")
          data.push({
            orgId,
            userId,
            employeeCode: a.code,
            firstName: a.r.firstName,
            lastName: a.r.lastName,
            phone: a.r.phone || null,
            designation: a.r.designation,
            departmentId: deptByName.get(a.r.department.toLowerCase()) ?? null,
            locationId: locByName.get(a.r.location.toLowerCase()) ?? null,
            managerId: a.mgr.empId,
            employmentType: a.r.employmentType ? TYPE_MAP[typeKey(a.r.employmentType)] : "FULL_TIME",
            joinDate: parseDate(a.r.joinDate),
            dateOfBirth: a.r.dateOfBirth ? parseDate(a.r.dateOfBirth) : null,
            gender: a.r.gender,
            grade: a.r.grade,
            employeeTypeLabel: a.r.employmentType || null,
            employeeRole: a.r.employeeRole,
            companyName: a.r.companyName,
            workMode: a.r.workMode,
            workLocation: a.r.workLocation,
            shiftTimings: a.r.shiftTimings,
            serviceLine: a.r.serviceLine,
            serviceRegion: a.r.serviceRegion,
            personalEmail: a.r.personalEmail,
            maritalStatus: a.r.maritalStatus,
            aboutMe: a.r.aboutMe,
          })
        }
        await tx.employee.createMany({ data })

        // Managers who are in this same batch can only be linked now that everyone exists
        const links = rows.filter((a) => a.mgr.batchKey)
        if (links.length > 0) {
          const made = await tx.employee.findMany({
            where: { orgId, employeeCode: { in: rows.map((a) => a.code) } },
            select: { id: true, employeeCode: true, user: { select: { email: true } } },
          })
          const idByCode = new Map<string, string>(made.map((m) => [norm(m.employeeCode), m.id]))
          const idByEmail = new Map<string, string>(made.map((m) => [m.user.email.toLowerCase(), m.id]))
          for (const a of links) {
            const key = a.mgr.batchKey ?? ""
            const mgrId = key.startsWith("email:") ? idByEmail.get(key.slice(6)) : idByCode.get(key.slice(5))
            const selfId = idByCode.get(norm(a.code))
            if (!mgrId || !selfId || mgrId === selfId) {
              errors.push({ row: a.rowNo, message: "Saved without a manager, because the manager was not saved" })
              continue
            }
            await tx.employee.update({ where: { id: selfId }, data: { managerId: mgrId } })
          }
        }

        return rows.length
      },
      { timeout: 60000, maxWait: 10000 }
    )
  } catch (e) {
    console.error("[employees] batch failed", e)
    throw new ImportError("Could not save this batch. Nothing from it was saved, so you can run it again.")
  }

  return { ok: true, okRows: created, errors }
}
