import { describe, expect, it } from "vitest"
import { EMAIL_EVENTS, eventOf, fillSubject, isAddress, peopleProblem, subjectProblem } from "./email-templates"

const leave = eventOf("leave-approved")!

describe("the emails", () => {
  it("lets nobody else get an email with a code, a password or a personal link", () => {
    expect(EMAIL_EVENTS.filter((e) => e.private).map((e) => e.key)).toEqual(["invite-link", "reset-link", "password-code", "candidate-link", "candidate-code", "welcome"])
    for (const e of EMAIL_EVENTS.filter((x) => x.private)) expect(e.manager, e.key).toBeUndefined()
    for (const e of EMAIL_EVENTS) if (e.vars.some((v) => v.kind === "code")) expect(e.private, e.key).toBeTruthy()
    expect(new Set(EMAIL_EVENTS.map((e) => e.key)).size).toBe(EMAIL_EVENTS.length)
  })
  it("keeps the subject on one line, with known placeholders only", () => {
    expect(fillSubject("Hi {{employee_name}}", { employee_name: "A\r\nBcc: b@example.com" })).toBe("Hi A Bcc: b@example.com")
    expect(subjectProblem(leave, "a\nBcc: x@example.com")).toContain("one line")
    expect(subjectProblem(leave, " ")).toBe("Write a subject")
    expect(subjectProblem(leave, "{{salary}}")).toContain("{{salary}}")
    expect(subjectProblem(eventOf("invite-link")!, "Go to {{link}}")).toBeTruthy()
    expect(subjectProblem(leave, "Hi {{ employee_name }}")).toBeNull()
  })
})

describe("peopleProblem", () => {
  it("accepts users, groups and addresses, and refuses the rest", () => {
    expect(peopleProblem(leave, ["user:abc1", "email:hr@example.com", "manager", "hr"], "CC")).toBeNull()
    expect(peopleProblem(leave, ["hr", "hr"], "CC")).toContain("twice")
    expect(peopleProblem(leave, ["email:a@b.com, c@d.com"], "CC")).toContain("not a valid")
    expect(peopleProblem(leave, ["everyone"], "CC")).toBeTruthy()
    expect(peopleProblem(leave, Array.from({ length: 11 }, (_, i) => `user:${i}`), "To")).toContain("10 people")
    expect(peopleProblem(eventOf("attendance-missed")!, ["manager"], "CC")).toBeTruthy()
    for (const e of EMAIL_EVENTS.filter((x) => x.private)) expect(peopleProblem(e, ["hr"], "CC")).toContain("Nobody can be added")
  })
  it("knows an address", () => {
    expect(["a@b.com", "first.last+x@mail.example.co"].every(isAddress)).toBe(true)
    expect(["a@b", "a b@c.com", "a@b.com\nx", "<a@b.com>", "a@@b.com"].some(isAddress)).toBe(false)
  })
})
