export const METRICS = {
  headcount: { title: "Headcount", unit: "people", step: "month", permission: "forecasting.workforce.view", ahead: [3, 6, 12] },
  attrition: { title: "People leaving", unit: "people", step: "month", permission: "forecasting.attrition.view", ahead: [3, 6, 12] },
  attendance: { title: "Attendance", unit: "percent", step: "day", permission: "forecasting.attendance.view", ahead: [2, 4, 8, 12] },
  leave: { title: "Leave", unit: "days", step: "week", permission: "forecasting.leave.view", ahead: [4, 13, 26] },
} as const
export type Metric = keyof typeof METRICS
export const METRIC_KEYS = Object.keys(METRICS) as Metric[]
export type Accuracy = "good" | "fair" | "low"

export type Point = { day: string; value: number }
export type Ahead = Point & { low80: number; high80: number; low95: number; high95: number }
export type Tried = { method: string; mae: number; rmse: number; wape: number | null; mape: number | null; used: boolean; baseline: boolean }

/** What a finished forecast keeps. An older one stays readable, so only add optional fields. */
export type StoredForecast = {
  version: 1
  actual: Point[]
  ahead: Ahead[]
  planned: (Point & { label: string })[] // facts, not estimates: joining dates, approved leave, holidays
  tried: Tried[] // the one that was used first
  rounds: number // tests on past data
  season: number | null // length of the repeating pattern that was used
  explain: { question: string; answer: string }[]
  extra?: { joined: number[]; left: number[] } // headcount: expected per month
  known?: boolean // facts already in the app (booked joiners, last working days, approved leave) moved the numbers
}
export type Made = { status: "READY"; method: string; accuracy: Accuracy; result: StoredForecast } | { status: "NOT_ENOUGH" | "CONFIRM"; message: string }
