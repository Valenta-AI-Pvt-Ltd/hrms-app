import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { seal, secretBoxReady, unseal } from "./secret-box"

const key = (n: number) => Buffer.alloc(32, n).toString("base64")

describe("secret box", () => {
  beforeEach(() => vi.stubEnv("PROFILE_ENCRYPTION_KEY", key(1)))
  afterEach(() => vi.unstubAllEnvs())

  it("gives the text back, and never stores it readable or twice the same", () => {
    const a = seal("अकाउंट 123456789", "emp-1")
    expect(unseal(a, "emp-1")).toBe("अकाउंट 123456789")
    expect(a).not.toContain("123456789")
    expect(seal("x", "emp-1")).not.toBe(seal("x", "emp-1"))
  })
  it("refuses another record, a changed text and another key", () => {
    const a = seal("secret", "emp-1")
    expect(() => unseal(a, "emp-2")).toThrow()
    const parts = a.split(".")
    parts[3] = Buffer.from("other!").toString("base64")
    expect(() => unseal(parts.join("."), "emp-1")).toThrow()
    vi.stubEnv("PROFILE_ENCRYPTION_KEY", key(2))
    expect(() => unseal(a, "emp-1")).toThrow()
  })
  it("does not work without a proper key", () => {
    for (const bad of ["", "short"]) {
      vi.stubEnv("PROFILE_ENCRYPTION_KEY", bad)
      expect(secretBoxReady()).toBe(false)
      expect(() => seal("x", "a")).toThrow()
    }
  })
})
