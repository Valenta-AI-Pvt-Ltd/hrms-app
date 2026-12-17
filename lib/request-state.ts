// The three lists of requests an approver can look at
export const REQUEST_STATES = [
  { id: "waiting", label: "Waiting for me" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
] as const
export type RequestState = (typeof REQUEST_STATES)[number]["id"]

export const requestState = (asked: string | undefined): RequestState => REQUEST_STATES.find((s) => s.id === asked)?.id ?? "waiting"
