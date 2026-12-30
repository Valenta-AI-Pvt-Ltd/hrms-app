import "server-only"
import { appUrl } from "@/lib/app-url"
import { cleanHtml } from "@/lib/email-builder/clean"
import { renderDesign } from "@/lib/email-builder/html"
import type { Design } from "@/lib/email-builder/design"
import { fillSubject, type EmailEvent } from "@/lib/email-templates"

/** The finished email: exactly what is sent, previewed and tested. */
export function buildEmail(event: EmailEvent, subject: string, design: Design, vars: Record<string, string>) {
  return { subject: fillSubject(subject, vars), html: renderDesign(design, { specs: event.vars, vars, company: vars.company_name ?? "", base: appUrl(), clean: cleanHtml }) }
}
