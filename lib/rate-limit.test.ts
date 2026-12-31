import { describe, expect, it } from "vitest"
import { allowCall, ipFrom, loginFailed, loginLocked, loginWorked, unlockAccount } from "@/lib/rate-limit"

describe("ipFrom", () => {
  it("uses the address the host sets, whatever the caller puts in x-forwarded-for", () => {
    const from = (xff: string) => ipFrom(new Headers({ "x-real-ip": "203.0.113.7", "x-forwarded-for": xff }))
    expect(from("10.200.0.1")).toBe("203.0.113.7")
    expect(from("10.200.0.1, 10.200.0.2")).toBe("203.0.113.7")
  })
  it("falls back to the entry the nearest proxy added, then to unknown", () => {
    expect(ipFrom(new Headers({ "x-forwarded-for": "10.0.0.1, 203.0.113.7" }))).toBe("203.0.113.7")
    expect(ipFrom(new Headers())).toBe("unknown")
  })
})

describe("allowCall", () => {
  it("refuses the call after the limit, for that key only", () => {
    for (let i = 0; i < 3; i++) expect(allowCall("test:a", 3, 60_000)).toBe(true)
    expect(allowCall("test:a", 3, 60_000)).toBe(false)
    expect(allowCall("test:b", 3, 60_000)).toBe(true)
  })
})

describe("sign-in lockout", () => {
  it("pauses one address after 5 wrong tries, others may still try", () => {
    const email = `pair-${Math.random()}@x.test`
    for (let i = 0; i < 5; i++) { expect(loginLocked(email, "1.1.1.1")).toBeNull(); loginFailed(email, "1.1.1.1") }
    expect(loginLocked(email, "1.1.1.1")).toBe(15)
    expect(loginLocked(email, "2.2.2.2")).toBeNull()
  })
  it("pauses the account after 20 wrong tries, whatever address they come from", () => {
    const email = `acct-${Math.random()}@x.test`
    for (let i = 0; i < 20; i++) loginFailed(email, `10.0.0.${i}`) // a new address each time
    expect(loginLocked(email, "10.9.9.9")).toBeGreaterThan(0)
    expect(loginLocked(email.toUpperCase(), "10.9.9.8")).toBeGreaterThan(0) // the same email in capitals
    unlockAccount(email) // a password reset
    expect(loginLocked(email, "10.9.9.9")).toBeNull()
  })
  it("a right password clears both counters", () => {
    const email = `ok-${Math.random()}@x.test`
    for (let i = 0; i < 4; i++) loginFailed(email, "3.3.3.3")
    loginWorked(email, "3.3.3.3")
    for (let i = 0; i < 4; i++) loginFailed(email, "3.3.3.3")
    expect(loginLocked(email, "3.3.3.3")).toBeNull()
  })
})
