import "server-only"
import { randomUUID } from "crypto"
import { mkdir, writeFile } from "fs/promises"
import path from "path"
import nodemailer, { type Transporter } from "nodemailer"

export { esc } from "@/lib/html"

/*
 * Sends email. MAIL_PROVIDER in the env file picks how:
 * - "gmail": SMTP through nodemailer, Gmail by default. Needs SMTP_USER (the Gmail or Google Workspace
 *   address) and SMTP_PASS (a 16-character App Password from Google account > Security > 2-Step
 *   Verification > App passwords, never the normal password). SMTP_HOST and SMTP_PORT default to
 *   smtp.gmail.com and 465, so any other SMTP server works too.
 * - "microsoft365": an Outlook mailbox through Microsoft Graph. Needs MS_GRAPH_TENANT_ID,
 *   MS_GRAPH_CLIENT_ID, MS_GRAPH_CLIENT_SECRET (an app registration with the Mail.Send application
 *   permission) and MAIL_FROM (the mailbox it sends as).
 * - Not set: whichever of the two has its settings filled in, Gmail first.
 * MAIL_FROM is the sender for both; with Gmail it defaults to SMTP_USER.
 * With neither set up, MAIL_DIR (local testing only) saves each email as an .html file instead,
 * and with no MAIL_DIR either nothing is sent and "off" is returned.
 */

export type Mail = { to: string | string[]; cc?: string[]; subject: string; html: string }
/** Everyone in To. The first is the person the email is for. */
export const toList = (m: Mail) => [m.to].flat()
export type MailResult = "sent" | "saved" | "off"
export const MAIL_PROVIDERS = ["gmail", "microsoft365"] as const
export type MailProvider = (typeof MAIL_PROVIDERS)[number]

const smtp = () => {
  const { SMTP_USER: user, SMTP_PASS: pass } = process.env
  if (!user || !pass) return null
  const port = Number(process.env.SMTP_PORT) || 465
  return {
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465, // 465 is TLS from the start; 587 upgrades with STARTTLS
    user,
    pass: pass.replace(/\s+/g, ""), // Google shows App Passwords in groups of four
    from: process.env.MAIL_FROM || user,
  }
}

const graph = () => {
  const { MS_GRAPH_TENANT_ID: tenant, MS_GRAPH_CLIENT_ID: client, MS_GRAPH_CLIENT_SECRET: secret, MAIL_FROM: from } = process.env
  return tenant && client && secret && from ? { tenant, client, secret, from } : null
}

/** The provider in use: the one MAIL_PROVIDER names when its settings are filled in, otherwise the first that is. */
export function mailProvider(): MailProvider | null {
  const asked = (process.env.MAIL_PROVIDER ?? "").trim().toLowerCase()
  if (asked === "gmail" || asked === "smtp") return smtp() ? "gmail" : null
  if (asked === "microsoft365" || asked === "outlook") return graph() ? "microsoft365" : null
  return smtp() ? "gmail" : graph() ? "microsoft365" : null
}

export const mailIsOn = () => !!mailProvider() || !!process.env.MAIL_DIR

/**
 * Developer-only: print onboarding links, one-time codes and temporary passwords to the server console so
 * the flow can be followed without email. Only when ONBOARDING_DEV_LOG=1 is set on purpose, the app is
 * not a production build, and no mailer is set up (a mail outage never writes secrets to the logs).
 */
export const devLogOn = () => process.env.ONBOARDING_DEV_LOG === "1" && process.env.NODE_ENV !== "production" && !mailIsOn()

// Gmail: one connection setup per server process, made again if the settings change
let cached: { key: string; transport: Transporter } | null = null

function transportFor(s: NonNullable<ReturnType<typeof smtp>>): Transporter {
  const key = `${s.host}:${s.port}:${s.user}:${s.pass}`
  if (cached?.key !== key) {
    cached = {
      key,
      transport: nodemailer.createTransport({
        host: s.host,
        port: s.port,
        secure: s.secure,
        requireTLS: !s.secure, // never send the password over a plain connection
        auth: { user: s.user, pass: s.pass },
        connectionTimeout: 15_000,
        greetingTimeout: 15_000,
        socketTimeout: 30_000,
      }),
    }
  }
  return cached.transport
}

// Microsoft 365: the sign-in token is kept until shortly before it runs out
let token: { value: string; until: number } | null = null

async function graphToken(g: NonNullable<ReturnType<typeof graph>>): Promise<string> {
  if (token && token.until > Date.now() + 60_000) return token.value
  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(g.tenant)}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: g.client, client_secret: g.secret, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`Microsoft sign-in failed: ${res.status}`)
  const body = (await res.json()) as { access_token: string; expires_in: number }
  token = { value: body.access_token, until: Date.now() + body.expires_in * 1000 }
  return token.value
}

const graphPerson = (address: string) => ({ emailAddress: { address } })

/** Sends one email. Throws when the mail service refuses it, so the caller can try again later. */
export async function sendMail(m: Mail): Promise<MailResult> {
  const provider = mailProvider()
  if (provider === "gmail") {
    const s = smtp()!
    const info = await transportFor(s).sendMail({ from: s.from, to: m.to, ...(m.cc?.length ? { cc: m.cc } : {}), subject: m.subject, html: m.html })
    // With several people it only fails by itself when all are refused. The person it is for must get it.
    if (info?.rejected?.some((r: string | { address: string }) => (typeof r === "string" ? r : r.address).toLowerCase() === toList(m)[0].toLowerCase()))
      throw new Error("The mail server refused the address of the person the email is for")
    return "sent"
  }
  if (provider === "microsoft365") {
    const g = graph()!
    const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(g.from)}/sendMail`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await graphToken(g)}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: { subject: m.subject, body: { contentType: "HTML", content: m.html }, toRecipients: toList(m).map(graphPerson), ccRecipients: (m.cc ?? []).map(graphPerson) },
        saveToSentItems: false,
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status !== 202) throw new Error(`Microsoft 365 did not send the email: ${res.status}`)
    return "sent"
  }
  const dir = process.env.MAIL_DIR
  if (!dir) return "off"
  await mkdir(dir, { recursive: true })
  // The random part keeps emails saved in the same millisecond apart
  const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}-${toList(m)[0].replace(/[^a-z0-9@._-]/gi, "_")}.html`
  await writeFile(path.join(dir, name), `<!-- To: ${toList(m).join(", ").replace(/--/g, "")} |${m.cc?.length ? ` CC: ${m.cc.join(", ").replace(/--/g, "")} |` : ""} Subject: ${m.subject.replace(/--/g, "")} -->\n${m.html}`)
  return "saved"
}
