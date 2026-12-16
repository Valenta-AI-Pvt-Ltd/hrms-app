import { z } from "zod"
import { isValidTimeZone } from "@/lib/settings-schema"

// An error whose message is safe and useful to show to the person
export class UserError extends Error {}

export type StructureResult = { ok: boolean; message?: string }

export function structureFailure(e: unknown): StructureResult {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if (e instanceof Error && ["Not signed in", "Not allowed", "Not found"].includes(e.message))
    return { ok: false, message: "You do not have permission to do this" }
  if (typeof e === "object" && e !== null && (e as { code?: unknown }).code === "P2002")
    return { ok: false, message: "That name or code is already used" }
  console.error("[structure]", e) // the real error stays in the server log
  return { ok: false, message: "Something went wrong. Please try again." }
}

const CODE = /^[A-Z0-9-]{2,10}$/

// Human Resources -> HR, Engineering -> ENGI, R&D Lab -> RDL
export function makeCode(name: string): string {
  const words = name.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().split(" ").filter(Boolean)
  if (words.length === 0) return "DEPT"
  const code = words.length > 1 ? words.map((w) => w[0]).join("").slice(0, 6) : words[0].slice(0, 4)
  return code.length >= 2 ? code : code + "X"
}

export type ParsedDepartment =
  | { ok: true; value: { name: string; code: string | null } }
  | { ok: false; message: string }

const deptSchema = z.object({
  name: z.string().trim().min(2, "Name must be 2 to 80 characters").max(80, "Name must be 2 to 80 characters"),
  code: z.string().trim().max(10, "The code can be up to 10 characters"),
})

// An empty code means "make one from the name"
export function parseDepartment(input: unknown): ParsedDepartment {
  const p = deptSchema.safeParse(input)
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Check the form and try again" }
  const code = p.data.code.toUpperCase()
  if (code && !CODE.test(code)) return { ok: false, message: "The code can use letters, numbers and dashes, 2 to 10 characters" }
  return { ok: true, value: { name: p.data.name, code: code || null } }
}

export type LocationValues = { name: string; city: string; country: string; timezone: string }
export type ParsedLocation = { ok: true; value: LocationValues } | { ok: false; message: string }

const locSchema = z.object({
  name: z.string().trim().min(2, "Name must be 2 to 80 characters").max(80, "Name must be 2 to 80 characters"),
  city: z.string().trim().min(2, "City must be 2 to 80 characters").max(80, "City must be 2 to 80 characters"),
  country: z.string().trim().min(2, "Country must be 2 to 60 characters").max(60, "Country must be 2 to 60 characters"),
  timezone: z.string().trim(),
})

export function parseLocation(input: unknown): ParsedLocation {
  const p = locSchema.safeParse(input)
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Check the form and try again" }
  if (!isValidTimeZone(p.data.timezone)) return { ok: false, message: "Choose a valid time zone, for example Asia/Kolkata" }
  return { ok: true, value: p.data }
}