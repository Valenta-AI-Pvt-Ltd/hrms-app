"use client"

import { useEffect, useState, useTransition } from "react"
import { Eye, EyeOff, Landmark } from "lucide-react"
import { showPayment } from "@/server/actions/payment"
import { inputCls } from "@/components/people/profile-inputs"
import { PAYMENT_FIELDS, type Payment } from "@/lib/payment-fields"

const HIDE_AFTER = 60_000 // ms

/** Bank and ID details on the profile. Full numbers only on request, and only for a minute. */
export function PaymentView({
  orgSlug,
  employeeId,
  values,
  problem,
}: {
  orgSlug: string
  employeeId: string
  values: Payment
  problem: string | null
}) {
  const [full, setFull] = useState<Payment | null>(null)
  const [error, setError] = useState("")
  const [pending, start] = useTransition()

  useEffect(() => {
    if (!full) return
    const t = setTimeout(() => setFull(null), HIDE_AFTER)
    return () => clearTimeout(t)
  }, [full])

  if (problem) return <p className="text-sm text-muted">{problem}</p>
  const anyHidden = PAYMENT_FIELDS.some((f) => f.hidden && values[f.key])

  const show = () =>
    start(async () => {
      setError("")
      const r = await showPayment(orgSlug, employeeId).catch(() => ({ ok: false as const, message: "Could not reach the server. Try again." }))
      if (r.ok) setFull(r.values)
      else setError(r.message)
    })

  return (
    <>
      <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {PAYMENT_FIELDS.map((f) => {
          const v = full?.[f.key] ?? values[f.key]
          return (
            <div key={f.key} className="flex min-w-0 items-start gap-3">
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-page text-muted">
                <Landmark className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0">
                <dt className="text-xs font-medium text-muted">{f.label}</dt>
                <dd className={`break-words text-[15px] ${v ? "font-medium text-ink" : "text-gray-400"}`}>{v || "Not added"}</dd>
              </div>
            </div>
          )
        })}
      </dl>
      {anyHidden && (
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <button
            type="button"
            disabled={pending}
            onClick={full ? () => setFull(null) : show}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"
          >
            {full ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            {full ? "Hide numbers" : pending ? "Opening…" : "Show full numbers"}
          </button>
          <p className="text-xs text-muted">Every time the full numbers are shown, it is recorded.</p>
          {error && (
            <p role="alert" className="w-full text-sm text-red-600">
              {error}
            </p>
          )}
        </div>
      )}
    </>
  )
}

/**
 * The same details in a form. Saved numbers show as their last 4 only and are replaced, not
 * edited. touched holds just what the person changed; "" means remove.
 */
export function PaymentInputs({
  values,
  touched,
  onChange,
  problem,
}: {
  values: Payment
  touched: Payment
  onChange: (p: Payment) => void
  problem: string | null
}) {
  if (problem) return <p className="text-sm text-muted sm:col-span-2">{problem}</p>
  const set = (key: string, v: string) => onChange({ ...touched, [key]: v })
  const undo = (key: string) => onChange(Object.fromEntries(Object.entries(touched).filter(([k]) => k !== key)))

  return PAYMENT_FIELDS.map((f) => {
    const isTouched = f.key in touched
    const id = `payment-${f.key}`
    if (f.hidden && values[f.key] && !isTouched)
      return (
        <div key={f.key} className="text-sm">
          <span className="text-muted">{f.label}</span>
          <div className="mt-1 flex h-10 items-center gap-1">
            <span className="flex-1 font-medium text-ink">{values[f.key]}</span>
            <button
              type="button"
              aria-label={`Change ${f.label}`}
              onClick={() => set(f.key, "")}
              className="h-9 rounded-lg px-2 text-sm font-medium text-brand hover:bg-page"
            >
              Change
            </button>
          </div>
        </div>
      )
    return (
      <div key={f.key} className="text-sm">
        <label htmlFor={id} className="text-muted">
          {f.label}
        </label>
        <input
          id={id}
          className={inputCls}
          autoComplete="off"
          spellCheck={false}
          maxLength={f.max + 10 /* spaces are taken out on save */}
          value={isTouched ? touched[f.key] : (values[f.key] ?? "")}
          onChange={(e) => set(f.key, e.target.value)}
        />
        {f.hidden && values[f.key] && (
          <p className="mt-1 text-xs text-muted">
            {touched[f.key] ? `Replaces ${values[f.key]}.` : `Left empty, ${values[f.key]} is removed.`}{" "}
            <button type="button" onClick={() => undo(f.key)} className="font-semibold text-brand underline">
              Keep the old one
            </button>
          </p>
        )}
      </div>
    )
  })
}
