import { Prisma } from "@prisma/client"

// Money in payroll is always Decimal. A lint rule forbids Number(), Math and toNumber() in this folder.
export type Money = Prisma.Decimal
export const D = (v: Prisma.Decimal.Value): Money => new Prisma.Decimal(v)
export const ZERO = D(0)
export const sum = (list: Money[]): Money => list.reduce((a, b) => a.plus(b), ZERO)
export const least = (a: Money, b: Money): Money => (a.lt(b) ? a : b)
export const most = (a: Money, b: Money): Money => (a.gt(b) ? a : b)

// The only places where an amount is rounded
/** To the paisa. Half a paisa goes up. */
export const paisa = (v: Money): Money => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
/** To the nearest rupee. 50 paise go up. */
export const rupee = (v: Money): Money => v.toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)
/** To the next rupee, for ESI */
export const rupeeUp = (v: Money): Money => v.toDecimalPlaces(0, Prisma.Decimal.ROUND_UP)
export const rupeeDown = (v: Money): Money => v.toDecimalPlaces(0, Prisma.Decimal.ROUND_DOWN)
export const text = (v: Money): string => v.toFixed(2)
