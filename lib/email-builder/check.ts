import type { EmailEvent } from "@/lib/email-templates"
import { subjectProblem } from "@/lib/email-templates"
import { NETWORKS, slotOf, type Design, type DocNode } from "./design"
import { cleanHtml } from "./clean"
import { allBlocks } from "./edit"
import { htmlSlots, mayStand, secretInUrl } from "./slots"

/* What must be right before a template can be used. A draft may still have all of these. */

export type Problem = { text: string; id?: string } // id: the block it is about
const SLOTS = /\{\{\s*([^{}]*?)\s*\}\}/g
const slots = (s: string) => [...s.matchAll(SLOTS)].map((m) => m[1])
const show = (k: string) => `{{${k.slice(0, 40)}}}`

function docSlots(n: DocNode): string[] {
  const own = n.type === "variable" ? [String(n.attrs?.key)] : n.type === "text" ? slots(n.text ?? "") : []
  return [...own, ...docLinks(n, false).flatMap(slots), ...(n.content ?? []).flatMap(docSlots)]
}
/** The addresses of the links in a text. */
function docLinks(n: DocNode, deep = true): string[] {
  return [...(n.marks ?? []).map((m) => m.attrs?.href ?? "").filter(Boolean), ...(deep ? (n.content ?? []).flatMap((c) => docLinks(c)) : [])]
}

export function checkDesign(e: EmailEvent, subject: string, d: Design): { errors: Problem[]; warnings: Problem[] } {
  const errors: Problem[] = []
  const warnings: Problem[] = []
  const known = new Map(e.vars.map((v) => [v.key, v]))
  const wrongSubject = subjectProblem(e, subject)
  if (wrongSubject) errors.push({ text: wrongSubject })
  const blocks = allBlocks(d)
  if (!blocks.length) errors.push({ text: "The email is empty. Add some content." })

  const used = new Set<string>()
  for (const b of blocks) {
    const id = b.id
    const found = b.type === "text" || b.type === "heading" ? docSlots(b.doc) : b.type === "html" ? slots(cleanHtml(b.html)) : b.type === "button" ? [...slots(b.text), ...slots(b.href)] : b.type === "social" ? b.items.flatMap((i) => slots(i.href)) : "href" in b ? slots(b.href) : []
    for (const k of found) {
      if (known.has(k)) used.add(k)
      else errors.push({ text: `${show(k)} has no data in this email. Remove it or pick another variable.`, id })
    }
    const urls = b.type === "text" || b.type === "heading" ? docLinks(b.doc) : b.type === "social" ? b.items.map((i) => i.href) : "href" in b ? [b.href] : []
    const secret = urls.map((u) => secretInUrl(u, known)).find(Boolean) ?? (b.type === "html" ? htmlSlots(cleanHtml(b.html)).find((s) => !mayStand(known.get(s.key)?.kind, s.place))?.key : null)
    if (secret) errors.push({ text: `${show(secret)} cannot be a part of a link or picture address, because another website could read it there. Use it as text${known.get(secret)?.kind === "link" ? ", or as the whole link" : ""}.`, id })
    if (b.type === "button") {
      if (!b.text.trim()) errors.push({ text: "A button has no text", id })
      if (!b.href) errors.push({ text: "A button has no link", id })
      const slot = slotOf(b.href)
      if (slot && known.has(slot) && !known.get(slot)!.kind) errors.push({ text: `${show(slot)} is not a link, so the button cannot open it`, id })
      if (slots(b.text).some((k) => known.get(k)?.kind)) errors.push({ text: "A button can only show plain details, not a link or code", id })
    }
    if (b.type === "image" && !b.src) errors.push({ text: "An image block has no picture", id })
    if (b.type === "video" && (!b.src || !b.href)) errors.push({ text: "A video needs a thumbnail picture and a link to the video", id })
    if ((b.type === "image" || b.type === "video") && b.src && !b.alt.trim()) warnings.push({ text: "A picture has no description. Many people see it before the picture loads.", id })
    if (b.type === "logo" && !b.src) warnings.push({ text: "No logo is uploaded, so the company name is shown", id })
    if (b.type === "social") for (const i of b.items) if (!i.href) warnings.push({ text: `${NETWORKS[i.net]} has no link, so its icon is left out`, id })
  }
  for (const v of e.vars) if (v.required && !used.has(v.key)) errors.push({ text: `The email needs “${v.label}” ${show(v.key)}. Without it the email does not work.` })
  return { errors, warnings }
}
