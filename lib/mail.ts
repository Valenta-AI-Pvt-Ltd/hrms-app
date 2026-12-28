import "server-only"
import { mkdir, writeFile } from "fs/promises"
import path from "path"

/*
 * Sends email. Two ways, chosen by the environment:
 * - Microsoft 365 (Outlook), when MS_GRAPH_TENANT_ID, MS_GRAPH_CLIENT_ID, MS_GRAPH_CLIENT_SECRET and
 *   MAIL_FROM are set. An app registration with the Mail.Send application permission sends as the
 *   MAIL_FROM mailbox through Microsoft Graph.
 * - A folder, when MAIL_DIR is set and Microsoft 365 is not: each email is saved as an .html file.
 *   For local testing only.
 * With neither, nothing is sent and "off" is returned.
 */

export type Mail = { to: string; subject: string; html: string }
export type MailResult = "sent" | "saved" | "off"

const graph = () => {
  const { MS_GRAPH_TENANT_ID: tenant, MS_GRAPH_CLIENT_ID: client, MS_GRAPH_CLIENT_SECRET: secret, MAIL_FROM: from } = process.env
  return tenant && client && secret && from ? { tenant, client, secret, from } : null
}

export const mailIsOn = () => !!graph() || !!process.env.MAIL_DIR

/**
 * Developer-only: print onboarding links, one-time codes and temporary passwords to the server console so
 * the flow can be followed without email. Only when ONBOARDING_DEV_LOG=1 is set on purpose, the app is
 * not a production build, and no mailer is set up (a mail outage never writes secrets to the logs).
 */
export const devLogOn = () => process.env.ONBOARDING_DEV_LOG === "1" && process.env.NODE_ENV !== "production" && !mailIsOn()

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

/** Sends one email. Throws when Microsoft 365 refuses it, so the caller can try again later. */
export async function sendMail(m: Mail): Promise<MailResult> {
  const g = graph()
  if (g) {
    const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(g.from)}/sendMail`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await graphToken(g)}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: { subject: m.subject, body: { contentType: "HTML", content: m.html }, toRecipients: [{ emailAddress: { address: m.to } }] },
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
  const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${m.to.replace(/[^a-z0-9@._-]/gi, "_")}.html`
  await writeFile(path.join(dir, name), `<!-- To: ${m.to.replace(/--/g, "")} | Subject: ${m.subject.replace(/--/g, "")} -->\n${m.html}`)
  return "saved"
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }
/** Text made safe to put inside an email's HTML. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c])
