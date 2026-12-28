import { describe, expect, it } from "vitest"
import { allowCall, ipFrom } from "@/lib/rate-limit"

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
