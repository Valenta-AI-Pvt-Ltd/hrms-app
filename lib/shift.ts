export type Shift = { start: number; end: number; label: string } // minutes after midnight

/** "9:00 AM To 6:00 PM" (from the Zoho import) as minutes after midnight; 9:30 to 18:30 when missing. */
export function parseShift(text: string | null | undefined): Shift {
  const fallback = { start: 9 * 60 + 30, end: 18 * 60 + 30, label: "9:30 AM to 6:30 PM" }
  if (!text) return fallback
  const times = [...text.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/gi)].slice(0, 2)
  if (times.length < 2) return fallback
  const toMin = (m: RegExpMatchArray) => {
    let h = Number(m[1]) % 12
    if ((m[3] ?? "").toUpperCase() === "PM") h += 12
    if (!m[3] && Number(m[1]) === 12) h = 12
    return h * 60 + Number(m[2] ?? 0)
  }
  const start = toMin(times[0])
  const end = toMin(times[1])
  return end > start ? { start, end, label: text.trim() } : fallback
}

/** 570 → "9:30 AM" */
export function clockLabel(min: number) {
  const h = Math.floor(min / 60) % 24
  const m = min % 60
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`
}
