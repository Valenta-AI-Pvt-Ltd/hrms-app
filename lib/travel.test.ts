import { describe, expect, it } from "vitest"
import {
  canDecide,
  canPay,
  claimWithinWindow,
  expenseCsvRow,
  money,
  partsTotal,
  requestCsvRow,
  round2,
  statusLabel,
  STATUS_LABEL,
  TRAVEL_ACCESS,
  TRAVEL_EXPENSE_HEAD,
  TRAVEL_REQUEST_HEAD,
  TRAVEL_ROLES,
  tripDays,
  validateExpense,
  validateRequest,
  type TravelExpenseInput,
  type TravelRequestInput,
} from "./travel"

const request = (over: Partial<TravelRequestInput> = {}): TravelRequestInput => ({
  fromCity: "Pune",
  toCity: "Dubai",
  departureDate: "2027-01-10",
  returnDate: "2027-01-14",
  purpose: "Customer workshop",
  billable: false,
  customerName: null,
  perDiem: "None",
  visaAgreed: true,
  ...over,
})

const expense = (over: Partial<TravelExpenseInput> = {}): TravelExpenseInput => ({
  placeOfVisit: "Dubai",
  tripStartDate: "2027-01-10",
  tripEndDate: "2027-01-14",
  purpose: "Customer workshop",
  totalAmount: 1000,
  tickets: 600,
  lodging: 300,
  incidentals: 100,
  localConveyance: 0,
  misc: 0,
  ...over,
})

describe("validateRequest", () => {
  it("accepts a good request", () => {
    expect(validateRequest(request())).toEqual({ ok: true })
  })

  it("needs both cities", () => {
    expect(validateRequest(request({ fromCity: " " }))).toEqual({ problem: "Enter the city you travel from" })
    expect(validateRequest(request({ toCity: "" }))).toEqual({ problem: "Enter the city you travel to" })
  })

  it("refuses a return before departure", () => {
    expect(validateRequest(request({ departureDate: "2027-01-14", returnDate: "2027-01-10" }))).toEqual({
      problem: "The return date cannot be before the departure date",
    })
  })

  it("allows a same-day trip", () => {
    expect(validateRequest(request({ departureDate: "2027-01-10", returnDate: "2027-01-10" }))).toEqual({ ok: true })
  })

  it("refuses an invalid date", () => {
    expect(validateRequest(request({ departureDate: "2027-13-40" }))).toEqual({ problem: "Enter a valid departure date" })
    expect(validateRequest(request({ returnDate: "not-a-date" }))).toEqual({ problem: "Enter a valid return date" })
  })

  it("needs a customer only when billable", () => {
    expect(validateRequest(request({ billable: true, customerName: "" }))).toEqual({ problem: "Enter the customer name for billable travel" })
    expect(validateRequest(request({ billable: true, customerName: "Acme" }))).toEqual({ ok: true })
    expect(validateRequest(request({ billable: false, customerName: null }))).toEqual({ ok: true })
  })

  it("checks the per diem is one of the bands", () => {
    expect(validateRequest(request({ perDiem: "Gold" }))).toEqual({ problem: "Choose a per diem from the list" })
    expect(validateRequest(request({ perDiem: "International – Tier 1" }))).toEqual({ ok: true })
    expect(validateRequest(request({ perDiem: null }))).toEqual({ ok: true })
  })
})

describe("validateExpense", () => {
  it("accepts a good expense", () => {
    expect(validateExpense(expense())).toEqual({ ok: true })
  })

  it("refuses a trip end before the start", () => {
    expect(validateExpense(expense({ tripStartDate: "2027-01-14", tripEndDate: "2027-01-10" }))).toEqual({
      problem: "The trip end date cannot be before the start date",
    })
  })

  it("needs a total above zero", () => {
    expect(validateExpense(expense({ totalAmount: 0, tickets: 0, lodging: 0, incidentals: 0 }))).toEqual({ problem: "Enter the total amount" })
  })

  it("refuses negative amounts", () => {
    expect(validateExpense(expense({ misc: -5 }))).toEqual({ problem: "Amounts cannot be negative" })
  })

  it("requires the total to match the parts when parts are given", () => {
    expect(validateExpense(expense({ totalAmount: 900 }))).toEqual({ problem: "The total (900) does not match the parts (1000)" })
    expect(validateExpense(expense({ totalAmount: 1000 }))).toEqual({ ok: true })
  })

  it("allows a total with no parts broken out", () => {
    expect(validateExpense(expense({ totalAmount: 500, tickets: 0, lodging: 0, incidentals: 0, localConveyance: 0, misc: 0 }))).toEqual({ ok: true })
  })
})

describe("helpers", () => {
  it("rounds to two places", () => {
    expect(round2(1000)).toBe(1000)
    expect(round2(12.344)).toBe(12.34)
    expect(round2(12.346)).toBe(12.35)
    expect(round2(0.1 + 0.2)).toBe(0.3)
  })

  it("sums the parts", () => {
    expect(partsTotal({ tickets: 600, lodging: 300, incidentals: 100 })).toBe(1000)
    expect(partsTotal({})).toBe(0)
  })

  it("counts trip days inclusive", () => {
    expect(tripDays("2027-01-10", "2027-01-14")).toBe(5)
    expect(tripDays("2027-01-10", "2027-01-10")).toBe(1)
    expect(tripDays("2027-01-14", "2027-01-10")).toBe(0)
    expect(tripDays("bad", "2027-01-10")).toBe(0)
  })

  it("only lets a pending record be decided", () => {
    expect(canDecide("PENDING")).toBe(true)
    expect(canDecide("APPROVED")).toBe(false)
    expect(canDecide("DRAFT")).toBe(false)
  })

  it("labels every status", () => {
    expect(STATUS_LABEL.CANCELLED).toBe("Cancelled")
  })
})

describe("statusLabel", () => {
  it("reads pending as waiting for the manager", () => {
    expect(statusLabel("PENDING", "requests")).toBe("Waiting for manager")
    expect(statusLabel("PENDING", "expenses")).toBe("Waiting for manager")
  })

  it("splits approved by tab: a claim then waits for Finance", () => {
    expect(statusLabel("APPROVED", "requests")).toBe("Approved")
    expect(statusLabel("APPROVED", "expenses")).toBe("Waiting for Finance")
  })

  it("labels a paid claim", () => {
    expect(statusLabel("PAID", "expenses")).toBe("Paid")
  })
})

describe("canPay", () => {
  it("allows only an approved claim to be paid", () => {
    expect(canPay("APPROVED")).toBe(true)
    expect(canPay("PENDING")).toBe(false)
    expect(canPay("PAID")).toBe(false)
    expect(canPay("DRAFT")).toBe(false)
  })
})

describe("permissions matrix", () => {
  it("gives every action a cell for every role", () => {
    for (const row of TRAVEL_ACCESS) {
      for (const role of TRAVEL_ROLES) {
        expect(row.cells[role]).toBeDefined()
      }
    }
  })

  it("keeps an employee and a plain manager from paying a claim", () => {
    const pay = TRAVEL_ACCESS.find((r) => r.action === "Mark a claim as paid")!
    expect(pay.cells.finance_admin.on).toBe(true)
    expect(pay.cells.employee.on).toBe(false)
    expect(pay.cells.manager.on).toBe(false)
    // An HR admin is a Finance admin in this app, so the defaults must not say otherwise.
    expect(pay.cells.hr_admin.on).toBe(true)
  })

  it("keeps an employee from approving, and lets an HR admin approve", () => {
    const approve = TRAVEL_ACCESS.find((r) => r.action === "Approve or reject")!
    expect(approve.cells.employee.on).toBe(false)
    expect(approve.cells.manager.on).toBe(true)
    expect(approve.cells.hr_admin.on).toBe(true)
  })
})

describe("csv", () => {
  it("builds a request row in head order, with the on-screen status wording", () => {
    const row = requestCsvRow({
      number: 7, name: "Esha", fromCity: "Pune", toCity: "Dubai",
      departureDate: "2027-01-10", returnDate: "2027-01-14", purpose: "Workshop",
      billable: true, customerName: "Acme", perDiem: "None", status: "PENDING", rejectionNote: null,
    })
    expect(row).toHaveLength(TRAVEL_REQUEST_HEAD.length)
    expect(row[0]).toBe(7)
    expect(row[7]).toBe("Yes")
    expect(row[10]).toBe("Waiting for manager")
    expect(row[11]).toBe("")
  })

  it("builds an expense row in head order, with the screen status and the extra columns", () => {
    const row = expenseCsvRow({
      number: 3, name: "Esha", placeOfVisit: "Dubai", tripStartDate: "2027-01-10", tripEndDate: "2027-01-14",
      purpose: "Workshop", tickets: 600, lodging: 300, incidentals: 100, localConveyance: 0, misc: 0, totalAmount: 1000, status: "PENDING",
      currency: "INR", requestCode: "TR-7", paidText: null, rejectionNote: null,
    })
    expect(row).toHaveLength(TRAVEL_EXPENSE_HEAD.length)
    expect(row[11]).toBe(1000)
    expect(row[12]).toBe("Waiting for manager")
    expect(row[13]).toBe("INR")
    expect(row[14]).toBe("TR-7")
  })
})

describe("claimWithinWindow", () => {
  it("allows a claim inside the window and refuses one past it", () => {
    expect(claimWithinWindow("2027-01-14", "2027-01-20")).toBe(true)
    expect(claimWithinWindow("2027-01-14", "2027-02-13")).toBe(true) // 30 days
    expect(claimWithinWindow("2027-01-14", "2027-02-14")).toBe(false) // 31 days
  })

  it("never blocks on a future trip or a bad date", () => {
    expect(claimWithinWindow("2027-03-01", "2027-01-20")).toBe(true)
    expect(claimWithinWindow("bad", "2027-01-20")).toBe(true)
  })
})

describe("money", () => {
  it("formats an amount with the rupee symbol and two places", () => {
    expect(money(1234.5, "INR")).toBe("₹1,234.50")
  })
})
