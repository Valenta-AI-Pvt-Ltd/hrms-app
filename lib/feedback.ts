// Feedback between colleagues. The keys are stored.
export const FEEDBACK_KINDS = { appreciation: "Appreciation", suggestion: "Suggestion" } as const
export type FeedbackKind = keyof typeof FEEDBACK_KINDS
