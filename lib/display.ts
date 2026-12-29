// How dates and times look for one person: their time zone and their date format.
// Server pages get it from getDisplay() in lib/preferences.ts, browser components from useDisplay().
// Pure, so it can be used and tested anywhere.

export const DATE_FORMATS = ["d MMM yyyy", "MMM d, yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"] as const
export type DateFormat = (typeof DATE_FORMATS)[number]
export const DEFAULT_DATE_FORMAT: DateFormat = "d MMM yyyy"
export const isDateFormat = (v: unknown): v is DateFormat => DATE_FORMATS.includes(v as DateFormat)

export type DisplaySettings = {
  timeZone: string // of the person
  companyTimeZone: string // attendance and leave are counted in this one
  dateFormat: DateFormat
}
type Options = Omit<Intl.DateTimeFormatOptions, "timeZone">

export const SHORT_DATE = { day: "numeric", month: "short" } as const
export const FULL_DATE = { day: "numeric", month: "short", year: "numeric" } as const

function dateText(date: Date, timeZone: string, format: DateFormat, o: Options) {
  const monthFirst = format === "MMM d, yyyy" || format === "MM/dd/yyyy"
  const words = (opts: Options) => date.toLocaleDateString(monthFirst ? "en-US" : "en-GB", { ...opts, timeZone })
  // Numbers only for a complete date. A day without a year stays in words, because 05/06 can be read two ways.
  if (!format.includes("MMM") && o.day && o.month && o.year) {
    const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).formatToParts(date)
    const of = (type: string) => parts.find((p) => p.type === type)!.value
    const numbers = format.replace("dd", of("day")).replace("MM", of("month")).replace("yyyy", of("year"))
    return o.weekday ? `${words({ weekday: o.weekday })}, ${numbers}` : numbers
  }
  return words(o)
}

/** The functions that turn dates into text for one person. */
export function makeDisplay(settings: DisplaySettings) {
  const { timeZone, dateFormat } = settings
  return {
    ...settings,
    /** A calendar day ("2026-12-15", or midnight UTC as date columns store it). The same day in every time zone. */
    day: (day: string | Date, o: Options = FULL_DATE) => dateText(new Date(day), "UTC", dateFormat, o),
    /** "14 Dec – 20 Dec 2026", or both dates in full when the person reads numbers. One day is written once. */
    range(from: string | Date, to: string | Date) {
      const [a, b] = [this.day(from), this.day(to)]
      return a === b ? a : `${dateFormat.includes("MMM") ? this.day(from, SHORT_DATE) : a} – ${b}`
    },
    /** The day of a moment, such as when something was sent, in the person's time zone. */
    on: (moment: string | Date, o: Options = FULL_DATE) => dateText(new Date(moment), timeZone, dateFormat, o),
    /** "9:05 AM" in the person's time zone. */
    time: (moment: string | Date) => new Date(moment).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone }),
    /** "15 Dec, 9:05 AM" in the person's time zone. */
    at(moment: string | Date) {
      return `${this.on(moment, SHORT_DATE)}, ${this.time(moment)}`
    },
    /** "15 Dec 2026, 9:05 AM" in the person's time zone, for history that goes back years. */
    dateTime(moment: string | Date) {
      return `${this.on(moment)}, ${this.time(moment)}`
    },
  }
}
export type Display = ReturnType<typeof makeDisplay>
