import { afterEach, describe, expect, it, vi } from "vitest"
import { devLogOn } from "./mail"

describe("devLogOn", () => {
  afterEach(() => vi.unstubAllEnvs())
  const set = (env: Record<string, string>) => {
    for (const k of ["ONBOARDING_DEV_LOG", "MAIL_DIR", "MS_GRAPH_TENANT_ID", "MS_GRAPH_CLIENT_ID", "MS_GRAPH_CLIENT_SECRET", "MAIL_FROM"]) vi.stubEnv(k, "")
    vi.stubEnv("NODE_ENV", "development")
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  }

  it("is off unless a developer opts in", () => {
    set({})
    expect(devLogOn()).toBe(false)
    set({ ONBOARDING_DEV_LOG: "1" })
    expect(devLogOn()).toBe(true)
  })

  it("is never on in production, even when opted in", () => {
    set({ ONBOARDING_DEV_LOG: "1", NODE_ENV: "production" })
    expect(devLogOn()).toBe(false)
  })

  it("is off when a mailer is set up, so a failed send never logs secrets", () => {
    set({ ONBOARDING_DEV_LOG: "1", MAIL_DIR: ".storage/mail" })
    expect(devLogOn()).toBe(false)
  })
})
