import type { EmailVar } from "@/lib/email-templates"
import { slotOf } from "./design"

/*
 * Where a placeholder may stand. A personal link, a one-time code or a password must reach only the person
 * the email is for. Inside the address of a link or picture it would also reach the website of that address,
 * and a picture is loaded without a click. So these are text, or a link as a whole: never a part of an address.
 */

const SLOT = /\{\{\s*([a-z_]+)\s*\}\}/g
type Specs = Map<string, EmailVar>

/** The first placeholder that may not be in this address, or null. */
export function secretInUrl(url: string, specs: Specs): string | null {
  const only = slotOf(url)
  if (only) return !specs.has(only) || specs.get(only)!.kind === "link" ? null : only
  return [...url.matchAll(SLOT)].map((m) => m[1]).find((k) => specs.get(k)?.kind) ?? null
}

/** Each placeholder in cleaned HTML, and whether it is text, inside a tag, or the whole address of a link. */
export function htmlSlots(html: string): { key: string; text: string; at: number; place: "text" | "tag" | "href" }[] {
  return [...html.matchAll(SLOT)].map((m) => {
    const before = html.slice(0, m.index)
    const after = html.slice(m.index + m[0].length)
    const place = !/<[^>]*$/.test(before) ? "text" : /<a\s(?:[^<>]*\s)?href="$/i.test(before) && after.startsWith('"') ? "href" : "tag"
    return { key: m[1], text: m[0], at: m.index, place }
  })
}
/** Whether a placeholder of this kind may stand there. */
export const mayStand = (kind: EmailVar["kind"], place: "text" | "tag" | "href") => place === "text" || !kind || kind === "text" || (kind === "link" && place === "href")
