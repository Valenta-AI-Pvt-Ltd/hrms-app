import { Tag } from "@/components/it-assets/parts"
import { STATUS_LABEL, type TravelStatus } from "@/lib/travel"

const TONE: Record<TravelStatus, "grey" | "amber" | "green" | "red"> = {
  DRAFT: "grey", PENDING: "amber", APPROVED: "green", REJECTED: "red", CANCELLED: "grey",
}

export function StatusTag({ status }: { status: TravelStatus }) {
  return <Tag tone={TONE[status]}>{STATUS_LABEL[status]}</Tag>
}

/** For the status filter chips: every status but a draft, which only its owner sees. */
export const STATUS_OPTIONS: (readonly [TravelStatus, string])[] = [
  ["PENDING", STATUS_LABEL.PENDING],
  ["APPROVED", STATUS_LABEL.APPROVED],
  ["REJECTED", STATUS_LABEL.REJECTED],
  ["CANCELLED", STATUS_LABEL.CANCELLED],
  ["DRAFT", STATUS_LABEL.DRAFT],
]
