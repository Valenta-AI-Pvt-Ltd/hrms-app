// Days are text such as "2027-04-30", so no time zone can move them. A month is "2027-04".
const DAY = 86400000
const at = (day: string) => Date.parse(`${day}T00:00:00Z`)
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const addDays = (day: string, n: number) => iso(at(day) + n * DAY)
/** Both days count */
export const daysFromTo = (from: string, to: string) => (to < from ? 0 : Math.round((at(to) - at(from)) / DAY) + 1)
export const firstDay = (month: string) => `${month}-01`
export const lastDay = (month: string) => addDays(firstDay(addMonths(month, 1)), -1)
export const daysIn = (month: string) => daysFromTo(firstDay(month), lastDay(month))
/** A day of the month, or its last day when the month is shorter */
export const dayIn = (month: string, day: number) => `${month}-${String(Math.min(day, daysIn(month))).padStart(2, "0")}`
export const monthOf = (day: string) => day.slice(0, 7)
export const monthNumber = (month: string) => Number(month.slice(5, 7))
export const dayNumber = (day: string) => Number(day.slice(8, 10))

export function addMonths(month: string, n: number) {
  const all = Number(month.slice(0, 4)) * 12 + monthNumber(month) - 1 + n
  return `${String(Math.floor(all / 12)).padStart(4, "0")}-${String((all % 12) + 1).padStart(2, "0")}`
}
/** The last month of the tax year, which runs from April to March */
export const taxYearEnd = (month: string) => addMonths(month, (15 - monthNumber(month)) % 12)
/** For example "2027-28" */
export const taxYearOf = (month: string) => {
  const end = Number(taxYearEnd(month).slice(0, 4))
  return `${end - 1}-${String(end % 100).padStart(2, "0")}`
}
/** ESI periods start in April and October */
export const isEsiPeriodStart = (month: string) => [4, 10].includes(monthNumber(month))
/** Years completed on a day */
export function ageOn(birth: string, day: string) {
  const years = Number(day.slice(0, 4)) - Number(birth.slice(0, 4))
  return day.slice(5) < birth.slice(5) ? years - 1 : years
}
