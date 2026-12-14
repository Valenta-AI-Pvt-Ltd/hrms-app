import { z } from "zod"
import { DATE_FORMATS, isValidTimeZone } from "@/lib/settings-schema"

export type CompanyValues = {
  name: string
  domain: string | null
  country: string
  currency: string
  timezone: string
  dateFormat: (typeof DATE_FORMATS)[number]
}

export type ParsedCompany = { ok: true; value: CompanyValues } | { ok: false; message: string }

const schema = z.object({
  name: z.string().trim().min(2, "Company name must be 2 to 120 characters").max(120, "Company name must be 2 to 120 characters"),
  domain: z.string().trim().max(253, "The domain is too long"),
  country: z.string().trim(),
  currency: z.string().trim(),
  timezone: z.string().trim(),
  dateFormat: z.enum(DATE_FORMATS, { message: "Choose a date format from the list" }),
})

// A plain host name such as valenta.io. No scheme, no path, no spaces.
const DOMAIN = /^(?!-)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/

export function parseCompany(input: unknown): ParsedCompany {
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form and try again" }
  const d = parsed.data

  const domain = d.domain.toLowerCase()
  if (domain && !DOMAIN.test(domain)) return { ok: false, message: "Domain must look like valenta.io, with no http:// or slashes" }
  if (!/^[A-Za-z]{2}$/.test(d.country)) return { ok: false, message: "Country must be a 2 letter code, for example IN" }
  if (!/^[A-Za-z]{3}$/.test(d.currency)) return { ok: false, message: "Currency must be a 3 letter code, for example INR" }
  if (!isValidTimeZone(d.timezone)) return { ok: false, message: "Choose a valid time zone, for example Asia/Kolkata" }

  return {
    ok: true,
    value: {
      name: d.name,
      domain: domain || null,
      country: d.country.toUpperCase(),
      currency: d.currency.toUpperCase(),
      timezone: d.timezone,
      dateFormat: d.dateFormat,
    },
  }
}