"use server"

import { z } from "zod"
import { UserError } from "@/lib/employee-edit"
import { allowCall, clientIp } from "@/lib/rate-limit"
import type { StepKey } from "@/lib/joiners"
import { STEP_KEYS } from "@/lib/joiners"
import type { RunResult } from "@/server/run"
import {
  saveDependents, saveEducation, saveExperience, saveResponses, saveSkills, saveStep, signOutForm, startOtp, submitForm, verifyOtp,
} from "@/server/joiner-form"

/** Public actions for the candidate: no account, just the link and the one-time code. */
async function pub(change: () => Promise<string>): Promise<RunResult> {
  try {
    return { ok: true, message: await change() }
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message }
    console.error("[joiner-form action]", e)
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}

const token = z.string().trim().min(10).max(200)
const code = z.string().trim().min(4).max(10)
const stepKey = z.enum(STEP_KEYS as [StepKey, ...StepKey[]])

export async function startOtpAction(rawToken: string): Promise<RunResult> {
  const t = token.safeParse(rawToken)
  if (!t.success) return { ok: false, message: "This link is not valid" }
  if (!allowCall(`onboard-otp:${await clientIp()}`, 10, 60 * 60 * 1000)) return { ok: false, message: "Too many codes requested. Try again later." }
  return pub(() => startOtp(t.data))
}

export async function verifyOtpAction(rawToken: string, rawCode: string): Promise<RunResult> {
  const t = token.safeParse(rawToken)
  const c = code.safeParse(rawCode)
  if (!t.success || !c.success) return { ok: false, message: "Enter the 6-digit code" }
  if (!allowCall(`onboard-verify:${await clientIp()}`, 20, 60 * 60 * 1000)) return { ok: false, message: "Too many tries. Try again later." }
  return pub(() => verifyOtp(t.data, c.data))
}

export async function signOutFormAction(): Promise<RunResult> {
  return pub(async () => {
    await signOutForm()
    return "Signed out"
  })
}

const patch = z.record(z.string().max(40), z.unknown())
export async function saveStepAction(step: StepKey, input: unknown): Promise<RunResult> {
  const k = stepKey.safeParse(step)
  if (!k.success) return { ok: false, message: "Unknown section" }
  const p = patch.safeParse(input)
  if (!p.success) return { ok: false, message: "Could not save" }
  return pub(async () => {
    await saveStep(k.data, p.data)
    return "Saved"
  })
}

export async function saveSkillsAction(skills: string[]): Promise<RunResult> {
  const s = z.array(z.string().max(60)).max(30).safeParse(skills)
  if (!s.success) return { ok: false, message: "Could not save skills" }
  return pub(async () => {
    await saveSkills(s.data)
    return "Saved"
  })
}

const nstr = z.string().nullable().optional()
const eduRows = z.array(z.object({ id: nstr, school: z.string().nullable().default(""), degree: nstr, field: nstr, completion: nstr, interests: nstr, notes: nstr })).max(15)
export async function saveEducationAction(rows: z.input<typeof eduRows>): Promise<RunResult> {
  const r = eduRows.safeParse(rows)
  if (!r.success) return { ok: false, message: "Could not save education" }
  return pub(async () => {
    await saveEducation(r.data)
    return "Saved"
  })
}

// Each role is checked in lib/work-roles.ts; here only its shape
const role = z.object({ jobTitle: nstr, fromDate: nstr, toDate: nstr, description: nstr })
const expRows = z.array(z.object({ id: nstr, company: z.string().nullable().default(""), roles: z.array(role).max(20).default([]) })).max(15)
export async function saveExperienceAction(rows: z.input<typeof expRows>): Promise<RunResult> {
  const r = expRows.safeParse(rows)
  if (!r.success) return { ok: false, message: "Could not save experience" }
  return pub(async () => {
    await saveExperience(r.data)
    return "Saved"
  })
}

const depRows = z.array(z.object({ id: nstr, name: z.string().nullable().default(""), relationship: nstr, dateOfBirth: nstr })).max(15)
export async function saveDependentsAction(rows: z.input<typeof depRows>): Promise<RunResult> {
  const r = depRows.safeParse(rows)
  if (!r.success) return { ok: false, message: "Could not save dependents" }
  return pub(async () => {
    await saveDependents(r.data)
    return "Saved"
  })
}

const responseValues = z.array(z.object({ key: z.string().min(1).max(60), value: z.string().max(5000) })).max(200)
export async function saveResponsesAction(values: z.input<typeof responseValues>): Promise<RunResult> {
  const v = responseValues.safeParse(values)
  if (!v.success) return { ok: false, message: "Could not save your answers" }
  return pub(async () => {
    await saveResponses(v.data)
    return "Saved"
  })
}

export async function submitFormAction(): Promise<RunResult> {
  return pub(() => submitForm())
}
