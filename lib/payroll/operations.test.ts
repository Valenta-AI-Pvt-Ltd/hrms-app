import { describe, expect, it } from "vitest"
import type { Role } from "@prisma/client"
import { isRecent, mayApprove, OPERATIONS, RECENT_MS, refusalFor, rule, scopeOf, seesAmounts, type Operation } from "./operations"

// The approved table, written a second time on purpose: a change in operations.ts must be made here too.
// Order: Super Admin, HR Admin, HR Manager, Manager, Employee. A all, T team, O own, - no
const EXPECTED: Record<string, string> = {
  "A----": "saveSettings decideSalary decideRun lockRun unlockRun checkRule saveBankAccount releaseBatch",
  "AA---": "getSettings setWindow getDashboard listStructures saveComponent saveStructureVersion previewStructure retireStructure listSalaries assignSalary importRevisions savePayrollProfile saveInput savePreviousIncome importInputs syncInputs removeInput openPeriod closeInputs createRun calculateRun getRunProgress getRun getRunPerson compareRun acceptWarning submitRun listRules saveRegistration listFilings downloadFiling markFiled listDeclarations decideItem publishPayslips sendToPayroll decideLoan changeLoan decideAdvance previewArrears createArrears cancelArrears listSettlements prepareSettlement cancelSettlement listPayments removeBatch listJournals createBatch downloadBankFile recordResult holdSalary getReport exportReport saveMapping createJournal downloadJournal",
  "AAA--": "listInputs listPeriods listIssues",
  "AAOOO": "getSalaryHistory openProof downloadPayslip listLoans",
  "AAOTO": "listClaims openBill",
  "AA-T-": "decideClaim",
  "OOOOO": "getMyDeclaration saveMyDeclaration uploadProof listMyPayslips submitClaim withdrawClaim requestLoan withdrawLoan requestAdvance",
}
const ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"]
const ops = Object.keys(OPERATIONS) as Operation[]
const who = (role: Role, employeeId: string | null = "me") => ({ role, employeeId, userId: "u-me" })
const words = (s: string) => s.split(" ").sort()

describe("payroll permissions", () => {
  it("names every operation once", () => {
    expect(words(Object.values(EXPECTED).join(" "))).toEqual([...ops].sort())
  })

  it.each(Object.entries(EXPECTED))("%s", (pattern, names) => {
    for (const op of names.split(" ") as Operation[]) {
      expect(op + " " + ROLES.map((r) => scopeOf(op, who(r))?.[0] ?? "-").join("")).toBe(op + " " + pattern)
    }
  })

  // Every operation x role x whose record. The other company is tested with a database.
  it.each(ops)("%s: own, team and other records", (op) => {
    const r = rule(op)
    for (const role of ROLES) {
      const scope = scopeOf(op, who(role))
      const no = (s: { employeeId: string; managerId?: string }) => refusalFor(op, who(role), { ...s, madeById: "u-other" })
      const own = no({ employeeId: "me" }), team = no({ employeeId: "x", managerId: "me" }), other = no({ employeeId: "y", managerId: "z" })
      if (!scope) { expect([own, team, other]).toEqual(["NOT_FOUND", "NOT_FOUND", "NOT_FOUND"]); continue }
      expect(own).toBe(r.notOwn ? "OWN" : null)
      expect(team).toBe(scope === "OWN" ? "NOT_FOUND" : null)
      expect(other).toBe(scope === "ALL" ? null : "NOT_FOUND")
    }
  })

  it("needs a second person for salaries, runs and payments", () => {
    const list = ops.filter((o) => rule(o).secondPerson)
    expect([...list].sort()).toEqual(["decideRun", "decideSalary", "lockRun", "releaseBatch"])
    for (const op of list) {
      // The buttons follow the same rule: only a Super Admin, and not for their own work
      expect(ROLES.filter((r) => mayApprove(op, r, false, false))).toEqual(["SUPER_ADMIN"])
      expect([mayApprove(op, "SUPER_ADMIN", true, false), mayApprove(op, "SUPER_ADMIN", true, true), mayApprove(op, "HR_ADMIN", true, true)]).toEqual([false, true, false])
      const s = { employeeId: "x", madeById: "u-me" }
      expect(refusalFor(op, who("SUPER_ADMIN"), s)).toBe("SAME_PERSON")
      expect(refusalFor(op, who("SUPER_ADMIN"), s, true)).toBeNull()
      expect(refusalFor(op, who("SUPER_ADMIN"), { ...s, madeById: null })).toBe("SAME_PERSON")
    }
    // The setting for one person does not let anybody approve their own salary
    expect(refusalFor("decideSalary", who("SUPER_ADMIN"), { employeeId: "me", madeById: "u-me" }, true)).toBe("OWN")
  })

  it("gives an account without an employee record nothing of its own", () => {
    expect(scopeOf("listMyPayslips", who("SUPER_ADMIN", null))).toBeNull()
    expect(scopeOf("decideClaim", who("MANAGER", null))).toBeNull()
    // Two missing ids are not the same person
    expect(refusalFor("assignSalary", who("SUPER_ADMIN", null), { employeeId: null })).toBeNull()
  })

  it("hides amounts from HR Managers", () => {
    for (const op of ops) if (scopeOf(op, who("HR_MANAGER")) === "ALL" && op !== "listPeriods") expect(seesAmounts(op, "HR_MANAGER")).toBe(false)
    expect(seesAmounts("listInputs", "HR_ADMIN")).toBe(true)
  })

  it("protects payments and downloads", () => {
    const having = (f: "recent" | "realOnly" | "audited") => ops.filter((o) => rule(o)[f]).sort()
    expect(having("recent")).toEqual(["downloadBankFile", "releaseBatch", "saveBankAccount", "saveSettings", "unlockRun"])
    expect(having("realOnly")).toEqual(["createBatch", "downloadBankFile", "downloadFiling", "recordResult", "releaseBatch", "removeBatch", "saveBankAccount"])
    for (const op of ops) if (rule(op).kind === "http" && op !== "getRunProgress") expect(rule(op).audited).toBeTruthy()
  })

  it("counts a sign-in as recent for 30 minutes", () => {
    expect(isRecent(1000, 1000 + RECENT_MS)).toBe(true)
    expect(isRecent(1000, 1001 + RECENT_MS)).toBe(false)
    expect(isRecent(undefined, 1000)).toBe(false)
    expect(isRecent(2000, 1000)).toBe(false)
  })
})
