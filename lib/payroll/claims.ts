/** Safe for the browser: no Decimal here. */
export const TRAVEL_CODE = "TRAVEL_CLAIM"
export const CLAIM_STATES = { PENDING: "Waits for a decision", APPROVED: "Approved", REJECTED: "Not approved", IN_PAYROLL: "In the next salary", PAID: "Paid", WITHDRAWN: "Taken back" } as const
export type ClaimState = keyof typeof CLAIM_STATES
export const LOAN_STATES = { REQUESTED: "Waits for a decision", ACTIVE: "Active", PAUSED: "Paused", CLOSED: "Paid back", REJECTED: "Not approved" } as const
