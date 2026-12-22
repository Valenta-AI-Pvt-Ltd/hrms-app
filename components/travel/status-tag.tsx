import { Tag } from "@/components/it-assets/parts"
import { STATUS_LABEL, statusLabel, type TravelStatus } from "@/lib/travel"

const TONE: Record<TravelStatus, "grey" | "amber" | "green" | "red" | "blue"> = {
  DRAFT: "grey", PENDING: "amber", APPROVED: "green", REJECTED: "red", CANCELLED: "grey", PAID: "blue",
}

/** The status pill. Pass `label` (e.g. the row's statusText) to show the tab-aware wording. */
export function StatusTag({ status, label }: { status: TravelStatus; label?: string }) {
  return <Tag tone={TONE[status]}>{label ?? STATUS_LABEL[status]}</Tag>
}

/** For the status filter chips, tab-aware: every status but a draft, which only its owner sees. */
export function statusOptions(tab: "requests" | "expenses"): (readonly [TravelStatus, string])[] {
  const base: TravelStatus[] = tab === "expenses"
    ? ["PENDING", "APPROVED", "PAID", "REJECTED", "CANCELLED", "DRAFT"]
    : ["PENDING", "APPROVED", "REJECTED", "CANCELLED", "DRAFT"]
  return base.map((s) => [s, statusLabel(s, tab)] as const)
}
