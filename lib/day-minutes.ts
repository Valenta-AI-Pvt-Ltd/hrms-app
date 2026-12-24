/** Minutes after midnight of a moment, in a time zone (used on the server and in the browser) */
export function minutesIn(moment: string | Date, timeZone: string) {
  const p = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).formatToParts(new Date(moment))
  const n = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0)
  return n("hour") * 60 + n("minute")
}
