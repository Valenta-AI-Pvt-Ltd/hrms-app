import { mkdtemp, readdir, rm } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { afterEach, describe, expect, it, vi } from "vitest"

const smtp = vi.hoisted(() => ({ options: [] as unknown[], sent: [] as unknown[], rejected: [] as string[], fail: false }))
vi.mock("nodemailer", () => ({
  default: {
    createTransport: (o: unknown) => {
      smtp.options.push(o)
      return { sendMail: async (m: unknown) => { if (smtp.fail) throw new Error("535 bad login"); smtp.sent.push(m); return { rejected: smtp.rejected } } }
    },
  },
}))
vi.mock("server-only", () => ({}))

import { devLogOn, mailIsOn, mailProvider, sendMail } from "./mail"

describe("devLogOn", () => {
  afterEach(() => vi.unstubAllEnvs())
  const set = (env: Record<string, string>) => {
    for (const k of ["ONBOARDING_DEV_LOG", "MAIL_DIR", "SMTP_USER", "SMTP_PASS", "SMTP_HOST", "SMTP_PORT", "MAIL_FROM", "MAIL_PROVIDER", "MS_GRAPH_TENANT_ID", "MS_GRAPH_CLIENT_ID", "MS_GRAPH_CLIENT_SECRET"]) vi.stubEnv(k, "")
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

describe("sendMail through Gmail SMTP", () => {
  afterEach(() => { vi.unstubAllEnvs(); smtp.options.length = 0; smtp.sent.length = 0; smtp.fail = false })
  const set = (env: Record<string, string>) => {
    for (const k of ["MAIL_DIR", "SMTP_USER", "SMTP_PASS", "SMTP_HOST", "SMTP_PORT", "MAIL_FROM", "MAIL_PROVIDER", "MS_GRAPH_TENANT_ID", "MS_GRAPH_CLIENT_ID", "MS_GRAPH_CLIENT_SECRET"]) vi.stubEnv(k, "")
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  }
  const mail = { to: "new.joiner@example.com", subject: "Hello", html: "<p>Hi</p>" }

  it("sends to several people and CC, and fails when the person it is for is refused", async () => {
    set({ SMTP_USER: "hrms@example.com", SMTP_PASS: "several people" })
    await sendMail({ ...mail, to: ["a@example.com", "b@example.com"], cc: ["c@example.com"] })
    expect(smtp.sent.at(-1)).toMatchObject({ to: ["a@example.com", "b@example.com"], cc: ["c@example.com"] })
    smtp.rejected = ["c@example.com"]
    expect(await sendMail({ ...mail, to: "a@example.com", cc: ["c@example.com"] })).toBe("sent")
    smtp.rejected = ["A@example.com"]
    await expect(sendMail({ ...mail, to: ["a@example.com", "b@example.com"] })).rejects.toThrow("refused")
    smtp.rejected = []
  })

  it("is off without a user and an app password", async () => {
    set({ SMTP_USER: "hrms@example.com" })
    expect(mailIsOn()).toBe(false)
    expect(await sendMail(mail)).toBe("off")
  })

  it("sends through smtp.gmail.com on 465 over TLS, from the account itself", async () => {
    set({ SMTP_USER: "hrms@example.com", SMTP_PASS: "abcd efgh ijkl mnop" })
    expect(mailIsOn()).toBe(true)
    expect(await sendMail(mail)).toBe("sent")
    expect(smtp.options.at(-1)).toMatchObject({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: "hrms@example.com", pass: "abcdefghijklmnop" } })
    expect(smtp.sent.at(-1)).toMatchObject({ from: "hrms@example.com", to: mail.to, subject: "Hello", html: "<p>Hi</p>" })
  })

  it("uses STARTTLS on 587 and the sender name from MAIL_FROM", async () => {
    set({ SMTP_USER: "u@example.com", SMTP_PASS: "x", SMTP_PORT: "587", MAIL_FROM: "Valenta HRMS <u@example.com>" })
    await sendMail(mail)
    expect(smtp.options.at(-1)).toMatchObject({ port: 587, secure: false, requireTLS: true })
    expect(smtp.sent.at(-1)).toMatchObject({ from: "Valenta HRMS <u@example.com>" })
  })

  it("throws when Gmail refuses, so the caller can try again", async () => {
    set({ SMTP_USER: "fail@example.com", SMTP_PASS: "x" })
    smtp.fail = true
    await expect(sendMail(mail)).rejects.toThrow("535")
  })
})

describe("mailProvider: picking Gmail or Microsoft 365 from the env file", () => {
  afterEach(() => vi.unstubAllEnvs())
  const gmail = { SMTP_USER: "hrms@example.com", SMTP_PASS: "x" }
  const m365 = { MS_GRAPH_TENANT_ID: "t", MS_GRAPH_CLIENT_ID: "c", MS_GRAPH_CLIENT_SECRET: "s", MAIL_FROM: "hrms@example.com" }
  const set = (env: Record<string, string>) => {
    for (const k of ["SMTP_USER", "SMTP_PASS", "MAIL_FROM", "MAIL_PROVIDER", "MS_GRAPH_TENANT_ID", "MS_GRAPH_CLIENT_ID", "MS_GRAPH_CLIENT_SECRET", "MAIL_DIR"]) vi.stubEnv(k, "")
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  }

  it("uses the one MAIL_PROVIDER names", () => {
    set({ ...gmail, ...m365, MAIL_PROVIDER: "microsoft365" })
    expect(mailProvider()).toBe("microsoft365")
    set({ ...gmail, ...m365, MAIL_PROVIDER: "gmail" })
    expect(mailProvider()).toBe("gmail")
  })

  it("is off when the named provider has no settings, rather than using the other", () => {
    set({ ...gmail, MAIL_PROVIDER: "microsoft365" })
    expect(mailProvider()).toBeNull()
    expect(mailIsOn()).toBe(false)
  })

  it("picks whichever is filled in when MAIL_PROVIDER is empty, Gmail first", () => {
    set(m365)
    expect(mailProvider()).toBe("microsoft365")
    set({ ...gmail, ...m365 })
    expect(mailProvider()).toBe("gmail")
    set({})
    expect(mailProvider()).toBeNull()
  })
})

describe("sendMail into MAIL_DIR", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

  it("keeps every email sent to one address in the same millisecond", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "hrms-mail-"))
    try {
      for (const k of ["SMTP_USER", "SMTP_PASS", "MAIL_PROVIDER", "MS_GRAPH_TENANT_ID", "MS_GRAPH_CLIENT_ID", "MS_GRAPH_CLIENT_SECRET"]) vi.stubEnv(k, "")
      vi.stubEnv("MAIL_DIR", dir)
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00Z") })
      const mail = { to: "same@example.com", subject: "Reset", html: "<p>Hi</p>" }
      expect(await Promise.all([sendMail(mail), sendMail(mail), sendMail(mail)])).toEqual(["saved", "saved", "saved"])
      expect(await readdir(dir)).toHaveLength(3)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
