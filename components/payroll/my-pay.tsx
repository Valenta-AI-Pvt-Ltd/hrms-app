"use client"

import Link from "next/link"
import { Download, FileText, ReceiptText } from "lucide-react"
import { mainBtn, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { rupees } from "@/lib/payroll/format"
import { cn } from "@/lib/utils"
import type { MyPayslips, PayslipData } from "@/server/payroll/payslips"
import { slipUrl } from "./payslip-view"

const MY_PAGES = [["payslips", "Payslips", "", "Payslips"], ["claims", "Claims", "/claims", "Claims"], ["loans", "Loans", "/loans", "Loans and advances"], ["tax", "Income tax", "/tax", "Income tax"]] as const
type MyPayPage = (typeof MY_PAGES)[number][0]

export function MyPayHeader({ orgSlug, page }: { orgSlug: string; page: MyPayPage }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden><ReceiptText className="h-6 w-6" /></span>
        <div><p className="text-[13px] text-muted">My pay</p><h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{MY_PAGES.find((p) => p[0] === page)![3]}</h1><p className="mt-0.5 text-[13px] text-muted">{page === "claims" ? "Only you, your manager and the payroll admins can see your claims" : "Only you and the payroll admins can see this"}</p></div>
      </div>
      <nav aria-label="My pay" className="max-w-full self-start overflow-x-auto rounded-2xl border border-line bg-white p-1 [scrollbar-width:none] sm:self-center">
        <ul className="flex">{MY_PAGES.map(([k, label, path]) => (
          <li key={k}><Link href={`/${orgSlug}/my-pay${path}`} aria-current={k === page ? "page" : undefined} className={cn("block whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold", k === page ? "bg-ink text-white" : "text-muted hover:bg-page hover:text-ink")}>{label}</Link></li>
        ))}</ul>
      </nav>
    </div>
  )
}
export const NoRecord = () => <p className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-muted">Your account has no employee record, so there is no salary to show.</p>

type Line = { name: string; amount: string }
const Lines = ({ title, lines, total }: { title: string; lines: Line[]; total?: Line }) => (
  <section>
    <h3 className="font-semibold text-ink">{title}</h3>
    <ul className="mt-1 divide-y divide-line">{lines.map((l, i) => <li key={i} className="flex justify-between gap-4 py-2"><span>{l.name}</span><span className="tabular-nums text-ink">{rupees(l.amount)}</span></li>)}</ul>
    {total && <p className="flex justify-between gap-4 border-t border-gray-300 pt-2 font-semibold text-ink"><span>{total.name}</span><span className="tabular-nums">{rupees(total.amount)}</span></p>}
  </section>
)

export function MyPayslipsView({ orgSlug, data, slip: p }: { orgSlug: string; data: MyPayslips; slip: PayslipData | null }) {
  const show = useDisplay()
  if (!p) return (
    <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-muted"><p className="text-base font-semibold text-ink">No payslip yet</p><p className="mt-1">Your payslip appears here after HR has published it. You then get a notice.</p></div>
  )
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <nav aria-label="Months" className="overflow-x-auto rounded-2xl border border-line bg-white p-1.5 lg:max-h-[36rem] lg:overflow-y-auto">
        <ul className="flex gap-1 lg:block lg:space-y-1">{data.payslips.map((s) => (
          <li key={s.id}><Link href={`/${orgSlug}/my-pay?slip=${s.id}`} scroll={false} aria-current={s.id === p.id ? "page" : undefined} className={cn("block whitespace-nowrap rounded-xl px-3 py-2 text-sm", s.id === p.id ? "bg-brand-tint text-brand-dark" : "hover:bg-page")}><span className="block font-semibold">{s.name}</span><span className="tabular-nums text-muted">{rupees(s.net)}</span></Link></li>
        ))}</ul>
      </nav>
      <div className="min-w-0 space-y-4">
        <article aria-label={`Payslip of ${p.monthName}`} className="rounded-2xl border border-line bg-white p-4 text-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div><h2 className="text-lg font-semibold text-ink">{p.monthName}</h2><p className="text-muted">Pay day {show.day(p.payDate)} · {p.paidDays} of {p.daysInMonth} days paid{p.unpaidDays !== "0" ? `, ${p.unpaidDays} unpaid` : ""}</p></div>
            <div className="flex flex-wrap gap-2"><a href={slipUrl(orgSlug, p.id)} target="_blank" rel="noreferrer" className={plainBtn}><FileText aria-hidden /> Open PDF</a><a href={`${slipUrl(orgSlug, p.id)}&download=1`} className={mainBtn}><Download aria-hidden /> Download</a></div>
          </div>
          <div className="mt-4 rounded-2xl bg-page p-4"><p className="text-[13px] text-muted">Net salary</p><p className="text-3xl font-semibold tabular-nums text-ink">{rupees(p.net)}</p></div>
          <div className="mt-5 grid gap-x-10 gap-y-6 md:grid-cols-2">
            <Lines title="Earnings" lines={p.earnings} total={{ name: "Gross salary", amount: p.gross }} />
            <Lines title="Deductions" lines={p.deductions} total={{ name: "Total deductions", amount: p.totalDeductions }} />
            {p.reimbursements.length > 0 && <Lines title="Costs paid back" lines={p.reimbursements} total={{ name: "Total paid back", amount: p.totalReimbursements }} />}
          </div>
          {p.employer.length > 0 && <details className="mt-5"><summary className="cursor-pointer font-semibold text-ink">Paid by the company on top</summary><div className="mt-2 max-w-md"><Lines title="" lines={p.employer} /></div></details>}
        </article>
        <section className="rounded-2xl border border-line bg-white p-4 text-sm sm:p-6">
          <h2 className="font-semibold text-ink">Totals of the tax year</h2>
          <p className="text-muted">From the payslips on this page. A tax year runs from April to March.</p>
          {data.years.map((y) => (
            <div key={y.year} className="mt-4"><h3 className="font-semibold text-ink">{y.year} <span className="font-normal text-muted">({y.months} {y.months === 1 ? "month" : "months"})</span></h3>
              <dl className="mt-1 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">{[["Gross salary", y.gross], ["Deductions", y.deductions], ["Net salary", y.net], ["Income tax", y.incomeTax], ["Provident Fund", y.providentFund], ...(y.reimbursements === "0.00" ? [] : [["Costs paid back", y.reimbursements]])].map(([k, v]) => <div key={k}><dt className="text-[13px] text-muted">{k}</dt><dd className="font-semibold tabular-nums text-ink">{rupees(v)}</dd></div>)}</dl>
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}
