import Link from "next/link"
import { ChartSpline, CheckCircle2, CircleAlert, Clock3, Hourglass, TriangleAlert } from "lucide-react"
import type { Accuracy, StoredForecast, Tried } from "@/lib/forecast/types"
import { cn } from "@/lib/utils"

/* Small parts of the forecasting pages that need no browser code. */

export const card = "rounded-2xl border border-line bg-white p-4 sm:p-5"
const LEVEL = {
  good: { text: "Good", icon: CheckCircle2, cls: "bg-emerald-50 text-emerald-800" },
  fair: { text: "Fair", icon: CircleAlert, cls: "bg-amber-50 text-amber-900" },
  low: { text: "Low", icon: TriangleAlert, cls: "bg-red-50 text-red-800" },
} as const
export function AccuracyBadge({ level }: { level: Accuracy }) {
  const { text, icon: Icon, cls } = LEVEL[level]
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", cls)}><Icon className="h-3.5 w-3.5" aria-hidden /> Accuracy: {text}</span>
}
export const Notice = ({ children }: { children: React.ReactNode }) => <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-950"><TriangleAlert className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden /> <span>{children}</span></p>

/** Why there is no forecast, and what can be done about it. */
export function NoForecast({ title, children, href, action, waiting = false }: { title: string; children: React.ReactNode; href?: string; action?: string; waiting?: boolean }) {
  const Icon = waiting ? Clock3 : Hourglass
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-white px-6 py-14 text-center">
      <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-xl bg-page text-muted"><Icon className="h-5 w-5" /></span>
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      <p className="max-w-lg text-sm text-muted">{children}</p>
      {href && action && <Link href={href} className="inline-flex h-10 items-center rounded-full bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark">{action}</Link>}
    </div>
  )
}

export const RISK = "What can go wrong?"

/** Each question beside its answer. What can go wrong has a card of its own. */
export const Why = ({ explain }: { explain: StoredForecast["explain"] }) => (
  <section className={card}>
    <h2 className="mb-2 text-base font-bold text-ink">Why this forecast</h2>
    <dl className="text-sm">{explain.filter((e) => e.question !== RISK).map((e) => <div key={e.question} className="grid grid-cols-1 gap-1 border-t border-[#f1f3f5] py-2.5 sm:grid-cols-[minmax(110px,34%)_minmax(0,1fr)] sm:gap-3"><dt className="font-semibold text-muted">{e.question}</dt><dd className="text-[#1f2937]">{e.answer}</dd></div>)}</dl>
  </section>
)

export const Risk = ({ children }: { children: React.ReactNode }) => (
  <section className="space-y-1.5 rounded-2xl border border-[#f3e2c7] bg-[#fffaf3] p-4 sm:p-5">
    <h2 className="text-base font-bold text-[#7a3b06]">{RISK}</h2>
    <p className="text-sm leading-relaxed text-[#4a2a08]">{children}</p>
  </section>
)

/** The headline of one forecast: what, for whom, the answer in words, and how much to trust it. */
export const Headline = ({ kicker, head, sub, accuracy }: { kicker: string; head: string; sub: string; accuracy: Accuracy | null }) => (
  <section aria-label="In short" className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 rounded-2xl border border-line bg-white px-5 py-5 sm:px-6">
    <div className="min-w-0 max-w-3xl space-y-1.5">
      <p className="text-[13px] font-semibold text-muted">{kicker}</p>
      <h2 className="text-xl font-bold leading-snug tracking-tight text-ink sm:text-[26px]">{head}</h2>
      <p className="text-sm text-[#374151]">{sub}</p>
    </div>
    {accuracy && <AccuracyBadge level={accuracy} />}
  </section>
)

/** A thin bar for how far the history has come. */
export const Progress = ({ share, label }: { share: number; label: string }) => (
  <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share)} className="block h-2 overflow-hidden rounded-full bg-[#eef1f4]"><span className="block h-full rounded-full bg-amber-600" style={{ width: `${Math.min(100, Math.max(2, share))}%` }} /></span>
)

/** A forecast that waits for more history: how far it has come, and when it may be ready. */
export function Waiting({ title, sub, text, share }: { title: string; sub: string; text: string; share: number | null }) {
  return (
    <section aria-label={title} className={cn(card, "flex flex-col gap-3")}>
      <div><h2 className="text-[15px] font-semibold text-ink">{title}</h2><p className="mt-0.5 text-xs text-muted">{sub}</p></div>
      <div className="flex min-h-48 flex-col items-center justify-center gap-2.5 rounded-xl bg-[#fffaf3] px-4 py-8 text-center">
        <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-line bg-white text-amber-700"><Hourglass className="h-5 w-5" /></span>
        <b className="text-[15px] font-semibold text-ink">Not enough data yet</b>
        <p className="max-w-md text-[13px] leading-relaxed text-muted">{text}</p>
        {share !== null && <span className="w-full max-w-xs"><Progress share={share} label="History collected so far" /></span>}
      </div>
    </section>
  )
}

/** A part that this person or this app does not have: said plainly, in place of an empty page. */
export const Locked = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex flex-col items-center gap-2.5 rounded-2xl border border-line bg-white px-6 py-12 text-center">
    <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-page text-muted"><ChartSpline className="h-[22px] w-[22px]" /></span>
    <h2 className="text-[17px] font-semibold text-ink">{title}</h2>
    <p className="max-w-md text-sm leading-relaxed text-muted">{children}</p>
  </section>
)

const one = (v: number | null, end = "") => (v === null ? "–" : `${v.toLocaleString("en-IN", { maximumFractionDigits: 1 })}${end}`)
export const Methods = ({ tried, unit }: { tried: Tried[]; unit: string }) => (
  <div>
    <table className="w-full text-[13px] text-ink">
      <caption className="sr-only">Methods that were tried</caption>
      <thead><tr className="border-b border-line text-xs text-muted"><th scope="col" className="py-1.5 pr-3 text-left font-semibold">Method</th><th scope="col" className="px-2 py-1.5 text-right font-semibold" title="Mean absolute error: how far off it was on average">Off by ({unit})</th><th scope="col" className="hidden px-2 py-1.5 text-right font-semibold sm:table-cell" title="Root mean square error: large misses count more">Large misses</th><th scope="col" className="px-2 py-1.5 text-right font-semibold" title="Weighted absolute percentage error: the error as a share of the real numbers">In percent</th></tr></thead>
      <tbody>{tried.map((t) => <tr key={t.method} className="border-b border-line last:border-0"><th scope="row" className={cn("py-2 pr-3 text-left", t.used ? "font-semibold" : "font-normal")}>{t.method}{t.used && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Used</span>}{t.baseline && <span className="ml-2 text-[11px] font-normal text-muted">simple</span>}</th><td className="px-2 py-2 text-right tabular-nums">{one(t.mae)}</td><td className="hidden px-2 py-2 text-right tabular-nums sm:table-cell">{one(t.rmse)}</td><td className="px-2 py-2 text-right tabular-nums">{one(t.wape, "%")}</td></tr>)}</tbody>
    </table>
  </div>
)
