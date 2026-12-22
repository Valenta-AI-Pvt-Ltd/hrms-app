"use server"

// Leave grant, comp off and work from home
import { z } from "zod"
import { SHORT_DATE } from "@/lib/display"
import { notifyEmployee } from "@/lib/notify"
import { getDisplay } from "@/lib/preferences"
import { askCompOff, cancelCompOff, decideCompOff, grantLeave } from "@/server/leave-credits"
import { run, valid, type RunResult } from "@/server/run"
import { tellApprover } from "@/server/tell-approver"
import { askWfh, cancelWfh, decideWfh } from "@/server/wfh"

const id = z.string().min(1).max(100)
const day = (what: string) =>
  z
    .string()
    .refine((v) => /^20\d{2}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v), `Choose ${what}`)
    .transform((v) => new Date(`${v}T00:00:00Z`))
const reason = z.string().trim().min(3, "Give a reason").max(500, "The reason can be up to 500 characters")
const daysText = (n: number) => (n === 0.5 ? "half a day" : `${n} day${n === 1 ? "" : "s"}`)
const dateText = async (d: Date) => (await getDisplay()).day(d, SHORT_DATE)

const grant = z.object({
  employeeId: id,
  leaveTypeId: id,
  days: z.number("Enter the number of days").positive("Enter the number of days").refine((n) => Number.isInteger(n * 2), "Use whole or half days"),
  validUntil: day("the last day these days can be used"),
  reason,
})
export async function giveLeave(orgSlug: string, input: z.input<typeof grant>): Promise<RunResult> {
  return run(orgSlug, "leave-grant", async (actor) => {
    const g = valid(grant, input)
    const { type } = await grantLeave(actor, g)
    await notifyEmployee({ orgId: actor.orgId, employeeId: g.employeeId, title: "You got extra leave", body: `${daysText(g.days)} of ${type}, to use by ${await dateText(g.validUntil)}. Reason: ${g.reason}`, type: "leave", link: `/${actor.orgSlug}/leave` })
    return "Leave granted"
  })
}

const compOff = z.object({ workedOn: day("the day you worked"), days: z.union([z.literal(1), z.literal(0.5)]), reason })
export async function requestCompOff(orgSlug: string, input: z.input<typeof compOff>): Promise<RunResult> {
  return run(orgSlug, "comp-off", async (actor) => {
    const c = valid(compOff, input)
    if ((await askCompOff(actor, c)).approved) return "Comp off approved: you have no approver"
    await tellApprover(actor, "Comp off request", `asked for ${daysText(c.days)} of comp off for working on ${await dateText(c.workedOn)}.`, "team?tab=comp-off")
    return "Sent for approval"
  })
}
export async function withdrawCompOff(orgSlug: string, requestId: string): Promise<RunResult> {
  return run(orgSlug, "comp-off", async (actor) => {
    await cancelCompOff(actor, valid(id, requestId))
    return "Request cancelled"
  })
}
/** reject: the reason, or null to approve. */
export async function answerCompOff(orgSlug: string, requestId: string, reject: string | null): Promise<RunResult> {
  return run(orgSlug, "comp-off", async (actor) => {
    const why = reject === null ? null : valid(reason, reject)
    const r = await decideCompOff(actor, valid(id, requestId), why)
    const worked = `for working on ${await dateText(r.startsOn)}`
    await notifyEmployee({
      orgId: actor.orgId, employeeId: r.employeeId, type: "leave", link: `/${actor.orgSlug}/leave`,
      title: why === null ? "Comp off approved" : "Comp off rejected",
      body: why === null ? `You got ${daysText(r.days)} of comp off ${worked}. Use it by ${await dateText(r.validUntil)}.` : `Your comp off ${worked} was rejected. Reason: ${why}`,
    })
    return why === null ? "Comp off approved" : "Comp off rejected"
  })
}

const wfh = z.object({ from: day("the first day"), to: day("the last day"), reason })
export async function requestWfh(orgSlug: string, input: z.input<typeof wfh>): Promise<RunResult> {
  return run(orgSlug, "wfh", async (actor) => {
    const w = valid(wfh, input)
    const { days, approved } = await askWfh(actor, w)
    if (approved) return "Work from home approved: you have no approver"
    await tellApprover(actor, "Work from home request", `asked to work from home for ${daysText(days)} from ${await dateText(w.from)}.`, "work-from-home?view=team")
    return "Sent for approval"
  })
}
export async function withdrawWfh(orgSlug: string, requestId: string): Promise<RunResult> {
  return run(orgSlug, "wfh", async (actor) => {
    return (await cancelWfh(actor, valid(id, requestId))) === "all" ? "Request cancelled" : "The days from today are cancelled"
  })
}
/** reject: the reason, or null to approve. */
export async function answerWfh(orgSlug: string, requestId: string, reject: string | null): Promise<RunResult> {
  return run(orgSlug, "wfh", async (actor) => {
    const why = reject === null ? null : valid(reason, reject)
    const r = await decideWfh(actor, valid(id, requestId), why)
    await notifyEmployee({
      orgId: actor.orgId, employeeId: r.employeeId, type: "leave", link: `/${actor.orgSlug}/leave/work-from-home`,
      title: why === null ? "Work from home approved" : "Work from home rejected",
      body: `Your request from ${await dateText(r.fromDate)} for ${daysText(r.days)} was ${why === null ? "approved." : `rejected. Reason: ${why}`}`,
    })
    return why === null ? "Work from home approved" : "Work from home rejected"
  })
}
