import "server-only"
import { cache } from "react"
import { requireActor } from "@/lib/access"
import { DEFAULT_DATE_FORMAT, isDateFormat, makeDisplay, type DateFormat, type Display } from "@/lib/display"
import { unscopedPrisma } from "@/lib/prisma"
import { DEFAULT_TIMEZONE, getOrgSettings } from "@/lib/settings"
import { isValidTimeZone } from "@/lib/settings-schema"

export type Preferences = {
  timeZone: string | null // null: the same as the company
  dateFormat: DateFormat
  language: string
  muted: string[]
}

export async function loadPreferences(userId: string): Promise<Preferences> {
  const p = await unscopedPrisma.userPreference.findUnique({ where: { userId } })
  return {
    timeZone: isValidTimeZone(p?.timeZone) ? p.timeZone : null,
    dateFormat: isDateFormat(p?.dateFormat) ? p.dateFormat : DEFAULT_DATE_FORMAT,
    language: p?.language ?? "en",
    muted: p?.muted ?? [],
  }
}

/**
 * How dates look for the signed-in person. Read once per request.
 * Every page needs it, so a problem with a preference never breaks a page: the usual format is used.
 */
export const getDisplay = cache(async (): Promise<Display> => {
  let companyTimeZone = DEFAULT_TIMEZONE
  try {
    const actor = await requireActor()
    companyTimeZone = (await getOrgSettings(actor.orgId)).timezone
    const p = await loadPreferences(actor.userId)
    return makeDisplay({ companyTimeZone, timeZone: p.timeZone ?? companyTimeZone, dateFormat: p.dateFormat })
  } catch (e) {
    if (!(e instanceof Error && e.name === "AuthError")) console.error("[preferences] using the defaults", e)
    return makeDisplay({ companyTimeZone, timeZone: companyTimeZone, dateFormat: DEFAULT_DATE_FORMAT })
  }
})
