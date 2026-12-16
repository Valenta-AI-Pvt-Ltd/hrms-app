import { cn } from "@/lib/utils"

const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Awaiting approval", cls: "bg-amber-100 text-amber-900" },
  APPROVED: { label: "Approved", cls: "bg-emerald-50 text-emerald-800" },
  AUTO_APPROVED: { label: "Approved", cls: "bg-emerald-50 text-emerald-800" },
  REJECTED: { label: "Rejected", cls: "bg-red-50 text-red-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-page text-muted" },
}

export function StatusChip({ status, label }: { status: string; label?: string }) {
  const s = STATUS[status] ?? STATUS.PENDING
  return <span className={cn("inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", s.cls)}>{label ?? s.label}</span>
}
