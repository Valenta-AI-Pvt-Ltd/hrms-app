import { describe, expect, it } from "vitest"
import { contextFor } from "@/lib/calendar"
import {
  backAt, certificateDue, certificateNeed, detailLines, halvesNote, leaveKind, leaveLength, partOn, readDetails, readHalves, sharesTime,
} from "@/lib/leave-fields"

const d = (iso: string) => new Date(`${iso}T00:00:00Z`)
// Saturday and Sunday off, and a holiday on Friday 25 December
const ctx = contextFor({ weekendDays: [0, 6], holidays: [{ date: "2026-12-25", name: "Christmas", locationId: null, isOptional: false }] }, null)
const span = (from: string, to: string, fromHalf: string | null = null, toHalf: string | null = null) => ({ fromDate: d(from), toDate: d(to), fromHalf, toHalf })

describe("leave kinds", () => {
  it("reads the kind from the name and code", () => {
    const kinds = [
      ["Sick Leave", "SL"], ["Casual Leave", "CL"], ["Earned Leave", "EL"], ["Annual leave", "AL"], ["Maternity leave", "ML"], ["Paternity leave", "PTL"],
      ["Bereavement leave", "BRV"], ["Marriage leave", "MRG"], ["Leave without pay", "LWP"], ["Comp off", "COMPOFF"], ["Study leave", "STD"],
    ].map(([name, code]) => leaveKind({ name, code }))
    // New companies no longer get Casual or Earned leave, but companies that still have them keep
    // their forms: Casual stays its own kind, and Earned keeps the Annual form (with the phone field).
    expect(kinds).toEqual(["sick", "casual", "annual", "annual", "maternity", "paternity", "bereavement", "marriage", "unpaid", "compoff", "other"])
    expect(leaveKind({ name: "Anything", code: "X", madeByApp: true })).toBe("compoff")
  })

  it("asks for a certificate for sick leave of more than one day", () => {
    expect([certificateNeed("sick", 1), certificateNeed("sick", 1.5), certificateNeed("maternity", 1), certificateNeed("annual", 5)]).toEqual(["optional", "required", "required", "none"])
  })

  it("gives three working days to add a missing certificate", () => {
    expect(certificateDue(ctx, new Date("2026-12-22T15:00:00Z")).toISOString().slice(0, 10)).toBe("2026-12-28") // Wed, Thu, (Fri holiday, weekend), Mon
  })

  it("checks the extra fields and keeps names, not ids", () => {
    const people = new Map([["e1", "Ravi Kumar"]])
    expect(readDetails("annual", { handover: "e1", contact: "+91 98765 43210" }, people)).toEqual({ details: { handover: "Ravi Kumar", contact: "+91 98765 43210" } })
    expect(readDetails("annual", { handover: "someone" }, people)).toEqual({ problem: "Choose who covers your work from the list" })
    expect(readDetails("annual", { contact: "call me" }, people)).toMatchObject({ problem: expect.stringMatching(/phone number/) })
    expect(readDetails("bereavement", {}, people)).toEqual({ problem: "Enter the relation to you" })
    expect(readDetails("bereavement", { relation: "Neighbour" }, people)).toEqual({ problem: "Choose the relation from the list" })
    expect(readDetails("marriage", { eventDate: "2026-02-30" }, people)).toEqual({ problem: "Enter a valid wedding date" })
    // Fields of another kind are dropped
    expect(readDetails("sick", { handover: "e1", relation: "Parent" }, people)).toEqual({ details: {} })
    expect(detailLines("marriage", { eventDate: "2027-01-15", handover: "Ravi Kumar" })).toEqual(["Wedding date: 15 Jan 2027", "Covers the work: Ravi Kumar"])
  })

  it("reads and shows the phone on Earned Leave that older companies still have", () => {
    const earned = leaveKind({ name: "Earned Leave", code: "EL" })
    expect(earned).toBe("annual")
    const people = new Map([["e1", "Ravi Kumar"]])
    expect(readDetails(earned, { handover: "e1", contact: "+91 98765 43210" }, people)).toEqual({ details: { handover: "Ravi Kumar", contact: "+91 98765 43210" } })
    expect(detailLines(earned, { handover: "Ravi Kumar", contact: "+91 98765 43210" })).toEqual(["Covers the work: Ravi Kumar", "Phone while you are away: +91 98765 43210"])
  })

  it("still shows a stored detail even when the type's current form has dropped that field", () => {
    // A request saved on a type that now reads as the plain "other" form must not hide its phone
    expect(detailLines("other", { handover: "Ravi Kumar", contact: "+91 98765 43210" })).toEqual(["Covers the work: Ravi Kumar", "Phone while you are away: +91 98765 43210"])
  })
})

describe("half days", () => {
  it("allows halves only where they leave no gap", () => {
    expect(readHalves(d("2026-12-17"), d("2026-12-17"), "second", "")).toEqual({ fromHalf: "second", toHalf: null })
    expect(readHalves(d("2026-12-17"), d("2026-12-18"), "second", "first")).toEqual({ fromHalf: "second", toHalf: "first" })
    expect(readHalves(d("2026-12-17"), d("2026-12-18"), "full", "full")).toEqual({ fromHalf: null, toHalf: null })
    expect(readHalves(d("2026-12-17"), d("2026-12-18"), "first", "full")).toMatchObject({ problem: expect.any(String) })
    expect(readHalves(d("2026-12-17"), d("2026-12-18"), "full", "second")).toMatchObject({ problem: expect.any(String) })
    expect(readHalves(d("2026-12-17"), d("2026-12-17"), "evening", "")).toMatchObject({ problem: expect.any(String) })
  })

  it("counts working days and halves", () => {
    expect(leaveLength(ctx, span("2026-12-17", "2026-12-18"))).toBe(2)
    expect(leaveLength(ctx, span("2026-12-17", "2026-12-17", "first"))).toBe(0.5)
    expect(leaveLength(ctx, span("2026-12-17", "2026-12-21", "second", "first"))).toBe(2) // Thu ½, Fri, weekend, Mon ½
    expect(leaveLength(ctx, span("2026-12-24", "2026-12-26", null, "first"))).toBe(1) // the half falls on a Saturday
  })

  it("lets two halves of one day go together, and nothing else", () => {
    expect(sharesTime(span("2026-12-17", "2026-12-17", "first"), span("2026-12-17", "2026-12-17", "second"))).toBe(false)
    expect(sharesTime(span("2026-12-17", "2026-12-17", "first"), span("2026-12-17", "2026-12-17", "first"))).toBe(true)
    expect(sharesTime(span("2026-12-16", "2026-12-17", null, "first"), span("2026-12-17", "2026-12-18", "second"))).toBe(false)
    expect(sharesTime(span("2026-12-16", "2026-12-17"), span("2026-12-17", "2026-12-17", "second"))).toBe(true)
    expect(sharesTime(span("2026-12-16", "2026-12-16"), span("2026-12-17", "2026-12-18"))).toBe(false)
    // Old half-day requests count as the morning
    expect(partOn({ fromDate: d("2026-12-17"), toDate: d("2026-12-17"), isHalfDay: true }, d("2026-12-17"))).toBe("first")
  })

  it("says when the person is back", () => {
    expect(backAt(ctx, span("2026-12-17", "2026-12-18"))?.toISOString().slice(0, 10)).toBe("2026-12-21")
    expect(backAt(ctx, span("2026-12-17", "2026-12-17", "first"))?.toISOString().slice(0, 10)).toBe("2026-12-17") // in the afternoon
    expect(backAt(ctx, span("2026-12-16", "2026-12-17", null, "first"))?.toISOString().slice(0, 10)).toBe("2026-12-17")
    expect([halvesNote(span("2026-12-17", "2026-12-17", "second")), halvesNote(span("2026-12-16", "2026-12-18", "second", "first"))]).toEqual([
      "second half", "from the second half, until the first half",
    ])
  })
})
