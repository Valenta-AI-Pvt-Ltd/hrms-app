import { describe, expect, it } from "vitest"
import { parseCompany } from "./company-profile"

const good = {
  name: "Valenta",
  domain: "Valenta.io",
  country: "in",
  currency: "inr",
  timezone: "Asia/Kolkata",
  dateFormat: "DD/MM/YYYY",
}

describe("parseCompany", () => {
  it("cleans a valid form", () => {
    const r = parseCompany(good)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.value.domain).toBe("valenta.io")
      expect(r.value.country).toBe("IN")
      expect(r.value.currency).toBe("INR")
    }
  })

  it("accepts an empty domain as none", () => {
    const r = parseCompany({ ...good, domain: "" })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.value.domain).toBeNull()
  })

  it.each(["https://valenta.io", "valenta.io/home", "valenta", "a b.com", "-x.com"])("refuses the domain %s", (domain) => {
    expect(parseCompany({ ...good, domain }).ok).toBe(false)
  })

  it("refuses a short name", () => {
    expect(parseCompany({ ...good, name: "V" }).ok).toBe(false)
  })

  it("refuses a bad country, currency, time zone or date format", () => {
    expect(parseCompany({ ...good, country: "IND" }).ok).toBe(false)
    expect(parseCompany({ ...good, currency: "RS" }).ok).toBe(false)
    expect(parseCompany({ ...good, timezone: "Mars/Base" }).ok).toBe(false)
    expect(parseCompany({ ...good, dateFormat: "D/M/Y" }).ok).toBe(false)
  })
})