import Link from "next/link"
import { notFound } from "next/navigation"
import { Inbox, CheckCircle2, AlertTriangle } from "lucide-react"
import { auth } from "@/lib/auth"
import { getApprovalRows } from "@/server/employees-people"
import { ApprovalsTable } from "@/components/people/approvals-table"

export default async function ApprovalsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ type?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams
  const session = await auth()

  let rows
  try {
    rows = await getApprovalRows(orgSlug, { userId: session?.user?.id, orgId: session?.user?.orgId }, sp.type)
  } catch {
    notFound()
  }

  const types = [
    { key: undefined, label: "All requests" },
    { key: "Leave", label: "Leave" },
    { key: "Timesheet", label: "Timesheets" },
  ]

  const safe = rows.filter((r) => r.safe).length
  const figures = [
    { label: "Waiting for you", value: rows.length, icon: Inbox, tone: "bg-brand-tint text-brand" },
    { label: "Safe to approve", value: safe, icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600" },
    { label: "Check first", value: rows.length - safe, icon: AlertTriangle, tone: "bg-amber-50 text-amber-600" },
  ]

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold text-ink leading-tight">Approvals</h1>
        <p className="text-sm text-muted mt-1">
          {rows.length === 0
            ? "Nothing is waiting for you."
            : `${rows.length} ${rows.length === 1 ? "request is" : "requests are"} waiting for you. Safe ones are ticked for you.`}
        </p>
      </div>

      {/* Summary strip */}
      <section aria-label="Summary" className="grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line">
        {figures.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="relative bg-white px-5 py-4">
            <span className={`absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg ${tone}`} aria-hidden>
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="block text-[28px] font-semibold leading-none text-ink tabular-nums">{value}</span>
            <span className="mt-2 block text-sm text-muted">{label}</span>
          </div>
        ))}
      </section>

      {/* Request type */}
      <nav aria-label="Request type">
        <ul className="inline-flex rounded-lg bg-page p-1">
          {types.map((t) => {
            const on = sp.type === t.key
            return (
              <li key={t.label}>
                <Link
                  href={`/${orgSlug}/people/approvals${t.key ? "?type=" + t.key : ""}`}
                  aria-current={on ? "page" : undefined}
                  className={`block whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors ${
                    on ? "bg-white font-semibold text-ink shadow-sm" : "text-muted hover:text-ink"
                  }`}
                >
                  {t.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      <ApprovalsTable key={sp.type ?? "all"} rows={rows} orgSlug={orgSlug} />
    </div>
  )
}
