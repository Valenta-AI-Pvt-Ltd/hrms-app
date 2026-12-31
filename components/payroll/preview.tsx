import { rupees } from "@/lib/payroll/format"
import type { Preview } from "@/server/payroll/structures"

const Row = ({ label, value, strong = false, note }: { label: string; value: string; strong?: boolean; note?: string }) => (
  <div className={`flex items-baseline justify-between gap-4 py-1.5 ${strong ? "border-t border-line font-semibold" : ""}`}>
    <dt className="min-w-0">{label}{note && <span className="ml-1.5 text-xs font-normal text-muted">{note}</span>}</dt>
    <dd className="flex-shrink-0 tabular-nums">{rupees(value)}</dd>
  </div>
)
const zero = (v: string) => /^0(\.0+)?$/.test(v)

/** One full month of a salary, before deductions such as income tax. */
export function SalaryPreview({ data }: { data: Preview }) {
  return (
    <div className="rounded-2xl border border-line bg-page p-4 text-sm text-ink">
      <p className="text-[13px] font-semibold">One full month</p>
      <dl className="mt-1">
        {data.lines.filter((l) => l.kind !== "EMPLOYER_CONTRIBUTION").map((l) => <Row key={l.code} label={l.name} value={l.amount} note={l.overridden ? "set by hand" : undefined} />)}
        <Row label="Gross salary" value={data.gross} strong />
        {!zero(data.pfEmployee) && <Row label="PF, employee" value={data.pfEmployee} note="deducted" />}
        {!zero(data.esiEmployee) && <Row label="ESI, employee" value={data.esiEmployee} note="deducted" />}
        {!zero(data.pfEmployer) && <Row label="PF, employer" value={data.pfEmployer} note="paid by the company" />}
        {!zero(data.esiEmployer) && <Row label="ESI, employer" value={data.esiEmployer} note="paid by the company" />}
        <Row label="Cost for the company" value={data.employerCost} strong />
      </dl>
      <p className="mt-2 text-xs text-muted">An estimate. Professional Tax and income tax are calculated in each payroll. PF and ESI count on wages of {rupees(data.wages)}.</p>
      {data.notes.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-amber-800">{data.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
    </div>
  )
}
