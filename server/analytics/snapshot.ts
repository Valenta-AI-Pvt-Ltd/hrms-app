import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { employedOn, groupBy } from "@/lib/analytics/people"
import { plusDays } from "@/lib/analytics/period"
import { orgToday } from "@/lib/dates"
import { makeDisplay } from "@/lib/display"
import { getOrgSettings } from "@/lib/settings"
import { unscopedPrisma } from "@/lib/prisma"
import { dayFacts, leaveDays } from "@/server/analytics/day-facts"
import { loadPeople, type Scope } from "@/server/analytics/scope"

/*
 * Counts of yesterday per department, location and employment type. The app keeps only today's department of a
 * person, so without this the past of a department is lost. No page reads it yet; forecasts will.
 */

/** Everybody of one company, for a job that has no signed-in person. */
export async function companyScope(orgId: string, day: Date, now: Date): Promise<Scope> {
  const [people, settings] = await Promise.all([loadPeople(orgId), getOrgSettings(orgId)])
  const today = orgToday(settings.timezone, now)
  return {
    actor: { orgId } as Actor, orgId, company: true, all: people, people, today, now, settings, payroll: false, departments: new Map(), locations: new Map(),
    period: { preset: "own", from: day, to: day, before: { from: day, to: day } }, filters: { department: "", location: "", type: "", manager: "" },
    show: makeDisplay({ timeZone: settings.timezone, companyTimeZone: settings.timezone, dateFormat: "d MMM yyyy" }),
  }
}

export async function snapshotDay(orgId: string, day: Date, now = new Date()): Promise<number> {
  const s = await companyScope(orgId, day, now)
  const [{ facts }, leave] = await Promise.all([dayFacts(s, day, day), leaveDays(s, day, day)])
  const key = (p: { departmentId: string | null; locationId: string | null; employmentType: string }) => [p.departmentId, p.locationId, p.employmentType].join("|")
  const factsBy = groupBy(facts, (f) => key(f.person)), leaveBy = groupBy(leave, (l) => key(l.person))
  const here = s.people.filter((p) => employedOn(p, day))
  const same = (d: Date | null) => d?.getTime() === day.getTime()
  const rows = [...groupBy(here, key)].map(([k, list]): Prisma.WorkforceSnapshotCreateManyInput => {
    const sum = (f: "expected" | "present" | "absent") => (factsBy.get(k) ?? []).reduce((n, x) => n + x[f], 0)
    const { departmentId, locationId, employmentType } = list[0]
    return { orgId, day, departmentId, locationId, employmentType, headcount: list.length, joined: list.filter((p) => same(p.joinDate)).length, left: list.filter((p) => same(p.exitDate)).length, expected: sum("expected"), present: sum("present"), absent: sum("absent"), onLeave: (leaveBy.get(k) ?? []).reduce((n, l) => n + l.size, 0) }
  })
  // Written again as a whole, so running it twice is safe
  await unscopedPrisma.$transaction([unscopedPrisma.workforceSnapshot.deleteMany({ where: { orgId, day } }), unscopedPrisma.workforceSnapshot.createMany({ data: rows })])
  return rows.length
}

/** Yesterday for every real company, and earlier days of the last week that were missed. A sandbox has made-up people, so it is left out. */
export async function runSnapshots(now = new Date()): Promise<{ companies: number; days: number; failed: number }> {
  const orgs = await unscopedPrisma.organization.findMany({ where: { sandboxOfId: null }, select: { id: true } })
  let days = 0, failed = 0
  for (const { id } of orgs) {
    try {
      const today = orgToday((await getOrgSettings(id)).timezone, now)
      const have = new Set((await unscopedPrisma.workforceSnapshot.findMany({ where: { orgId: id, day: { gte: plusDays(today, -7) } }, select: { day: true }, distinct: ["day"] })).map((r) => r.day.getTime()))
      const first = await unscopedPrisma.workforceSnapshot.findFirst({ where: { orgId: id }, select: { id: true } })
      for (let back = first ? 7 : 1; back >= 1; back--) {
        const day = plusDays(today, -back)
        if (have.has(day.getTime())) continue
        await snapshotDay(id, day, now)
        days++
      }
    } catch (e) {
      failed++
      console.error("[snapshots] one company failed", e)
    }
  }
  return { companies: orgs.length, days, failed }
}
