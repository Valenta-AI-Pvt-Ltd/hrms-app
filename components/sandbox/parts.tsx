import Link from "next/link"
import { cn } from "@/lib/utils"
import { SANDBOX_STATUS, type ChangeKind, type SandboxStatus, type ShownField } from "@/lib/sandbox"

/* Small pieces the sandbox pages share. */

export const card = "rounded-2xl border border-line bg-white p-5"
const pill = "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"

const STATUS_CLS: Record<SandboxStatus, string> = {
  DRAFT: "bg-page text-ink", ACTIVE: "bg-brand-tint text-brand-dark", TESTING: "bg-amber-100 text-amber-900",
  READY: "bg-emerald-50 text-emerald-800", PUBLISHED: "bg-emerald-600 text-white", ARCHIVED: "bg-gray-200 text-gray-700",
}
export const StatusPill = ({ status }: { status: SandboxStatus }) => <span title={SANDBOX_STATUS[status].hint} className={cn(pill, STATUS_CLS[status])}>{SANDBOX_STATUS[status].label}</span>

const KIND: Record<ChangeKind, { label: string; cls: string }> = {
  CREATED: { label: "New", cls: "bg-emerald-50 text-emerald-800" },
  MODIFIED: { label: "Changed", cls: "bg-brand-tint text-brand-dark" },
  DELETED: { label: "Deleted", cls: "bg-red-50 text-red-700" },
}
export const KindPill = ({ kind }: { kind: ChangeKind }) => <span className={cn(pill, KIND[kind].cls)}>{KIND[kind].label}</span>

export function SandboxTabs({ orgSlug, page }: { orgSlug: string; page: "" | "changes" | "history" | "emails" }) {
  const tabs = [["", "Overview"], ["changes", "Compare and publish"], ["history", "History"], ["emails", "Held emails"]] as const
  return (
    <nav aria-label="Sandbox pages" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <ul className="flex gap-1 border-b border-line">
        {tabs.map(([href, label]) => (
          <li key={href}>
            <Link href={`/${orgSlug}/settings/sandbox${href ? `/${href}` : ""}`} aria-current={page === href ? "page" : undefined}
              className={cn("-mb-px inline-flex h-11 items-center whitespace-nowrap border-b-2 px-3.5 text-sm", page === href ? "border-brand font-semibold text-ink" : "border-transparent font-medium text-muted hover:text-ink")}>{label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** Old and new side by side; one under the other on a phone. */
export function Diff({ fields, kind, left = "Production", right = "Sandbox" }: { fields: ShownField[]; kind: ChangeKind; left?: string; right?: string }) {
  if (!fields.length) return <p className="text-sm text-muted">No details were recorded.</p>
  return (
    <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line text-sm">
      {fields.map((f) => (
        <div key={f.label} className="grid gap-x-4 gap-y-1.5 px-3.5 py-2.5 sm:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1fr)]">
          <dt className="font-medium text-ink">{f.label}</dt>
          <dd className={cn("min-w-0 break-words rounded-md px-2 py-0.5", kind === "CREATED" ? "hidden sm:block" : "bg-red-50 text-red-900")}>
            {kind !== "CREATED" && <><span className="mr-1.5 text-xs font-semibold text-red-700">{left}</span>{f.production}</>}
          </dd>
          <dd className={cn("min-w-0 break-words rounded-md px-2 py-0.5", kind === "DELETED" ? "text-muted" : "bg-emerald-50 text-emerald-900")}>
            {kind === "DELETED" ? "Deleted" : <><span className="mr-1.5 text-xs font-semibold text-emerald-700">{right}</span>{f.sandbox}</>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function Pager({ base, page, pages }: { base: string; page: number; pages: number }) {
  if (pages <= 1) return null
  const link = "font-medium text-brand hover:underline"
  const to = (n: number) => `${base}${base.includes("?") ? "&" : "?"}page=${n}`
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm">
      {page > 1 ? <Link href={to(page - 1)} className={link}>← Newer</Link> : <span />}
      <span className="text-muted">Page {page} of {pages}</span>
      {page < pages ? <Link href={to(page + 1)} className={link}>Older →</Link> : <span />}
    </nav>
  )
}

export const Empty = ({ title, children }: { title: string; children?: React.ReactNode }) => (
  <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-5 py-10 text-center">
    <p className="font-semibold text-ink">{title}</p>
    {children && <div className="mx-auto mt-1 max-w-lg text-sm text-muted">{children}</div>}
  </div>
)
