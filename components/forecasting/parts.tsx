import Link from "next/link"
import { CheckCircle2, CircleAlert, Clock3, Hourglass, TriangleAlert } from "lucide-react"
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

/** Open on a computer. On a phone a person opens the part they want. */
export const Why = ({ explain }: { explain: StoredForecast["explain"] }) => (
  <section className={card}>
    <h2 className="text-[15px] font-semibold text-ink">Why this forecast</h2>
    <dl className="mt-3 space-y-3 text-sm">{explain.map((e) => <div key={e.question}><dt className="font-semibold text-ink">{e.question}</dt><dd className="mt-0.5 text-muted">{e.answer}</dd></div>)}</dl>
  </section>
)

const one = (v: number | null, end = "") => (v === null ? "–" : `${v.toLocaleString("en-IN", { maximumFractionDigits: 1 })}${end}`)
export const Methods = ({ tried, unit }: { tried: Tried[]; unit: string }) => (
  <div className="overflow-x-auto [scrollbar-width:thin]">
    <table className="w-full min-w-[26rem] text-[13px] text-ink">
      <caption className="sr-only">Methods that were tried</caption>
      <thead><tr className="border-b border-line text-xs text-muted"><th scope="col" className="py-1.5 pr-3 text-left font-semibold">Method</th><th scope="col" className="px-2 py-1.5 text-right font-semibold" title="Mean absolute error: how far off it was on average">Off by ({unit})</th><th scope="col" className="px-2 py-1.5 text-right font-semibold" title="Root mean square error: large misses count more">Large misses</th><th scope="col" className="px-2 py-1.5 text-right font-semibold" title="Weighted absolute percentage error: the error as a share of the real numbers">In percent</th></tr></thead>
      <tbody>{tried.map((t) => <tr key={t.method} className="border-b border-line last:border-0"><th scope="row" className={cn("py-2 pr-3 text-left", t.used ? "font-semibold" : "font-normal")}>{t.method}{t.used && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Used</span>}{t.baseline && <span className="ml-2 text-[11px] font-normal text-muted">simple</span>}</th><td className="px-2 py-2 text-right tabular-nums">{one(t.mae)}</td><td className="px-2 py-2 text-right tabular-nums">{one(t.rmse)}</td><td className="px-2 py-2 text-right tabular-nums">{one(t.wape, "%")}</td></tr>)}</tbody>
    </table>
  </div>
)
