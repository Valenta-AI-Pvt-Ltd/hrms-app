import { z } from "zod"
import { ACCRUALS } from "@/lib/leave-accrual"

// The rules for a leave type. Shared by Settings > Leave policy and by publishing from a sandbox.

// Half days are the smallest unit the leave pages use
export const leaveDays = z
  .number()
  .finite()
  .min(0)
  .max(365)
  .refine((n) => Number.isInteger(n * 2), "Use whole or half days")

export const leaveTypeSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(60),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{1,10}$/, "Code must be 1 to 10 letters or numbers"),
    description: z.string().trim().max(200).optional().transform((s) => s || null),
    daysAllowed: leaveDays,
    isPaid: z.boolean(),
    lopWhenShort: z.boolean().optional().default(false),
    carryForward: z.boolean(),
    maxCarry: leaveDays.nullable(),
    accrual: z.enum(ACCRUALS).optional().default("YEARLY"),
    lapseEachPeriod: z.boolean().optional().default(false),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Colour must look like #3A5A8C")
      .nullable()
      .optional()
      .transform((c) => c ?? null),
  })
  .transform((t) => ({ ...t, maxCarry: t.carryForward ? t.maxCarry : null, lopWhenShort: t.isPaid && t.lopWhenShort, lapseEachPeriod: t.accrual === "HALF_YEARLY" && t.lapseEachPeriod }))

export type LeaveTypeInput = z.input<typeof leaveTypeSchema>
export type LeaveTypeValues = z.output<typeof leaveTypeSchema>
