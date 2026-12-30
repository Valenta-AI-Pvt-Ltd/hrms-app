import type { EmailEvent } from "@/lib/email-templates"
import { designFromText, type Design } from "./design"

const made = new Map<string, Design>()
/** The app's own design of an email, used until an admin publishes another one. */
export function originalDesign(e: EmailEvent): Design {
  let d = made.get(e.key)
  if (!d) made.set(e.key, (d = designFromText(e.body, (k) => e.vars.find((v) => v.key === k)?.button)))
  return d
}
