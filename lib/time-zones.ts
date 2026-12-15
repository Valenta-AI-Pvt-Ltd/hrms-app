// Names that some systems still write in the old way
const RENAMED: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Rangoon": "Asia/Yangon",
  "Europe/Kiev": "Europe/Kyiv",
}

/** Every time zone with its difference now, for example "(GMT+05:30) Asia/Kolkata", from west to east. */
export function timeZoneOptions(now: Date, also: (string | null)[] = []) {
  const names = new Set([...Intl.supportedValuesOf("timeZone").map((z) => RENAMED[z] ?? z), "UTC", ...also.filter((z) => z !== null)])
  return [...names]
    .map((zone) => {
      const part = new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(now).find((p) => p.type === "timeZoneName")!.value
      const offset = part === "GMT" || part === "UTC" ? "GMT+00:00" : part
      const [, sign, h, m] = /([+-])(\d\d):(\d\d)/.exec(offset)!
      return { zone, label: `(${offset}) ${zone.replaceAll("_", " ")}`, minutes: (sign === "-" ? -1 : 1) * (Number(h) * 60 + Number(m)) }
    })
    .sort((a, b) => a.minutes - b.minutes || a.zone.localeCompare(b.zone))
    .map(({ zone, label }) => ({ zone, label }))
}
