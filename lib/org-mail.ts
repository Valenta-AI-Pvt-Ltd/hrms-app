import "server-only"
import { mailIsOn, sendMail, type Mail, type MailResult } from "@/lib/mail"
import { unscopedPrisma } from "@/lib/prisma"

/*
 * Every email the app sends goes through here, with the company it is sent for. An email from a sandbox is
 * never sent: it is kept in held_emails, where admins can read it. When the company cannot be looked up
 * this throws, so a doubt never becomes a sent email.
 */

async function isSandbox(orgId: string): Promise<boolean> {
  const org = await unscopedPrisma.organization.findUnique({ where: { id: orgId }, select: { sandboxOfId: true } })
  if (!org) throw new Error("The company of this email was not found")
  return org.sandboxOfId !== null
}

export async function sendOrgMail(orgId: string | null, m: Mail): Promise<MailResult> {
  if (!orgId) throw new Error("An email needs the company it is sent for")
  if (await isSandbox(orgId)) {
    await unscopedPrisma.heldEmail.create({ data: { orgId, to: `${[m.to].flat().join(", ")}${m.cc?.length ? ` · CC ${m.cc.join(", ")}` : ""}`.slice(0, 2000), subject: m.subject.slice(0, 300), html: m.html.slice(0, 400_000) } })
    return "saved"
  }
  return sendMail(m)
}

/** Whether an email for this company goes anywhere. A sandbox always keeps its emails, even with no mail service set up. */
export const orgMailIsOn = async (orgId: string): Promise<boolean> => (await isSandbox(orgId)) || mailIsOn()
