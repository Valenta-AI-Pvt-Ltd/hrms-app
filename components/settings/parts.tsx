"use client"

import type { ReactNode } from "react"
import { Check, Minus, Plus, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

/** A settings card's heading: an icon, a title and what it is for. */
export function SettingHead({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Icon className="h-5 w-5" aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        <p className="mt-0.5 text-sm text-muted">{text}</p>
      </div>
      {children}
    </div>
  )
}

/**
 * A number with − and + either side. The box can still be typed in; whole numbers only unless decimals is set.
 * The buttons keep the number between min and max.
 */
export function Stepper({ id, label, value, onChange, min, max, decimals = false }: { id: string; label: string; value: string; onChange: (v: string) => void; min: number; max: number; decimals?: boolean }) {
  const n = Number(value)
  const ok = value.trim() !== "" && Number.isFinite(n) && n >= min && n <= max && (decimals || Number.isInteger(n))
  const step = (by: number) => {
    const from = Number.isFinite(n) && value.trim() !== "" ? Math.round(n) : min
    onChange(String(Math.min(max, Math.max(min, from + by))))
  }
  const btn = "grid h-10 w-10 place-items-center text-muted hover:bg-page hover:text-ink disabled:opacity-40"
  return (
    <div className="inline-flex h-10 items-center rounded-full border border-gray-300 bg-white">
      <button type="button" onClick={() => step(-1)} disabled={ok && n <= min} aria-label={`${label}: one less`} className={cn(btn, "rounded-l-full")}><Minus className="h-4 w-4" aria-hidden /></button>
      <label htmlFor={id} className="sr-only">{label}</label>
      <input
        id={id}
        inputMode={decimals ? "decimal" : "numeric"}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(decimals ? /[^\d.]/g : /\D/g, "").slice(0, 6))}
        aria-invalid={!ok}
        className={cn("h-10 w-14 border-x border-gray-300 text-center text-sm font-semibold tabular-nums text-ink focus:outline-none", !ok && "text-red-600")}
      />
      <button type="button" onClick={() => step(1)} disabled={ok && n >= max} aria-label={`${label}: one more`} className={cn(btn, "rounded-r-full")}><Plus className="h-4 w-4" aria-hidden /></button>
    </div>
  )
}

/** An on/off switch that is a real checkbox underneath. */
export function Switch({ id, checked, onChange, label }: { id: string; checked: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <label htmlFor={id} className="relative inline-flex shrink-0 cursor-pointer items-center">
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="sr-only">{label}</span>
      <span aria-hidden className="h-6 w-11 rounded-full bg-gray-300 transition-colors peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40 peer-focus-visible:ring-offset-2" />
      <span aria-hidden className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
    </label>
  )
}

/** One choice of several, as a card: an icon, a title and what it means. A real radio underneath. */
export function OptionCard({ name, checked, onPick, icon: Icon, title, text }: { name: string; checked: boolean; onPick: () => void; icon: LucideIcon; title: string; text: ReactNode }) {
  return (
    <label className={cn("relative flex cursor-pointer flex-col gap-2 rounded-xl border p-4 transition-colors", checked ? "border-brand bg-brand/[0.04] ring-1 ring-brand" : "border-line hover:border-gray-300 hover:bg-page")}>
      <input type="radio" name={name} checked={checked} onChange={onPick} className="peer sr-only" />
      <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", checked ? "bg-brand text-white" : "bg-page text-muted")}><Icon className="h-[18px] w-[18px]" aria-hidden /></span>
      <span className="min-w-0">
        <span className="block pr-6 text-sm font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{text}</span>
      </span>
      <span aria-hidden className={cn("absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full border", checked ? "border-brand bg-brand text-white" : "border-gray-300 bg-white")}>{checked && <Check className="h-3 w-3" strokeWidth={3} />}</span>
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-xl peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40 peer-focus-visible:ring-offset-2" />
    </label>
  )
}
