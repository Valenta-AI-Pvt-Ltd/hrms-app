"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"

const NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const key = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, "0")}`
const parts = (k: string) => { const [y, m] = k.split("-").map(Number); return { y, m: m - 1 } }
const step = (k: string, n: number) => { const { y, m } = parts(k); const d = new Date(Date.UTC(y, m + n, 1)); return key(d.getUTCFullYear(), d.getUTCMonth()) }

const box = "inline-flex min-h-[38px] items-center rounded-[10px] border border-gray-300 bg-white text-[13px] font-semibold text-ink"
const arrow = cn(box, "w-[38px] justify-center hover:border-brand disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-gray-300")
const select = cn(box, "cursor-pointer px-3 pr-8 hover:border-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand")

/** One month at a time, from the first month there is anything to show up to this month: arrows, a month and a year. */
export function MonthPicker({ href, value, min, max }: { href: string; value: string; min: string; max: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const go = (k: string) => { const v = k < min ? min : k > max ? max : k; start(() => router.push(v === max ? href : `${href}?month=${v}`, { scroll: false })) }
  const now = parts(value), lo = parts(min), hi = parts(max)
  const years = Array.from({ length: hi.y - lo.y + 1 }, (_, i) => hi.y - i)
  return (
    <nav aria-label="Month" aria-busy={pending} className={cn("flex flex-wrap items-center gap-2", pending && "opacity-70")}>
      <button type="button" onClick={() => go(step(value, -1))} disabled={value <= min} aria-label="Month before" className={arrow}><ChevronLeft className="h-4 w-4" aria-hidden /></button>
      <label className="sr-only" htmlFor="my-month">Month</label>
      <select id="my-month" value={now.m} onChange={(e) => go(key(now.y, Number(e.target.value)))} className={select}>
        {NAMES.map((n, i) => <option key={n} value={i} disabled={key(now.y, i) < min || key(now.y, i) > max}>{n}</option>)}
      </select>
      <label className="sr-only" htmlFor="my-year">Year</label>
      <select id="my-year" value={now.y} onChange={(e) => go(key(Number(e.target.value), now.m))} className={select}>
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
      <button type="button" onClick={() => go(step(value, 1))} disabled={value >= max} aria-label="Month after" className={arrow}><ChevronRight className="h-4 w-4" aria-hidden /></button>
      {value !== max && <button type="button" onClick={() => go(max)} className={cn(box, "px-3 hover:border-brand")}>This month</button>}
    </nav>
  )
}
