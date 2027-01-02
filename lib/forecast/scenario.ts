import { z } from "zod"

/* "What if": plain arithmetic on assumptions that a person typed in. Not a prediction, so it has no range. */

export const assumptionsSchema = z.object({
  hires: z.number().int().min(0).max(500), // extra people
  hireMonth: z.number().int().min(1).max(12), // 1: the first month ahead
  attritionPct: z.number().min(-50).max(200), // more or fewer people leaving than expected
  growthPct: z.number().min(-50).max(200), // the whole group grows or shrinks by this until the last month
})
export type Assumptions = z.infer<typeof assumptionsSchema>
export const NO_CHANGE: Assumptions = { hires: 0, hireMonth: 1, attritionPct: 0, growthPct: 0 }

/** Headcount per month with the assumptions. `left`: how many people are expected to leave each month. */
export function scenario(forecast: number[], left: number[], a: Assumptions): number[] {
  let leavers = 0
  return forecast.map((v, i) => {
    leavers += (left[i] ?? 0) * (a.attritionPct / 100)
    const hired = i + 1 >= a.hireMonth ? a.hires : 0
    return Math.max(0, Math.round(v * (1 + (a.growthPct / 100) * ((i + 1) / forecast.length)) + hired - leavers))
  })
}
