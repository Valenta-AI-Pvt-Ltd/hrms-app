"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { updateCompany } from "@/server/actions/company"

export type CompanyFormValues = {
  name: string
  domain: string
  country: string
  currency: string
  timezone: string
  dateFormat: string
}

const FORMATS = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]
const inputCls = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-ink"

export function CompanyForm({
  orgSlug,
  slug,
  initial,
  timeZones,
}: {
  orgSlug: string
  slug: string
  initial: CompanyFormValues
  timeZones: string[]
}) {
  const router = useRouter()
  const [form, setForm] = useState<CompanyFormValues>(initial)
  const [message, setMessage] = useState("")
  const [done, setDone] = useState("")
  const [pending, start] = useTransition()

  const set = (k: keyof CompanyFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage("")
    setDone("")
    start(async () => {
      const res = await updateCompany(orgSlug, form)
      if (!res.ok) {
        setMessage(res.message ?? "Something went wrong")
        return
      }
      setDone("Saved")
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
      <section className="rounded-2xl border border-line bg-white">
        <h2 className="border-b border-line px-5 py-4 text-base font-semibold text-ink">Company</h2>
        <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="text-muted">Company name<RequiredMark /></span>
            <input className={inputCls} value={form.name} onChange={set("name")} maxLength={120} required />
          </label>
          <label className="block text-sm">
            <span className="text-muted">Domain</span>
            <input className={inputCls} value={form.domain} onChange={set("domain")} maxLength={253} placeholder="valenta.io" />
          </label>
          <label className="block text-sm">
            <span className="text-muted">Workspace address</span>
            <input className={inputCls + " bg-page text-muted"} value={slug} readOnly disabled />
            <span className="mt-1 block text-xs text-muted">It is part of every link, so it cannot be changed here.</span>
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-white">
        <h2 className="border-b border-line px-5 py-4 text-base font-semibold text-ink">Region</h2>
        <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="text-muted">Country (2 letters)<RequiredMark /></span>
            <input className={inputCls} value={form.country} onChange={set("country")} maxLength={2} placeholder="IN" required />
          </label>
          <label className="block text-sm">
            <span className="text-muted">Currency (3 letters)<RequiredMark /></span>
            <input className={inputCls} value={form.currency} onChange={set("currency")} maxLength={3} placeholder="INR" required />
          </label>
          <label className="block text-sm">
            <span className="text-muted">Time zone<RequiredMark /></span>
            <input className={inputCls} list="tz-list" value={form.timezone} onChange={set("timezone")} required />
            <datalist id="tz-list">
              {timeZones.map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
          </label>
          <label className="block text-sm">
            <span className="text-muted">Date format</span>
            <select className={inputCls} value={form.dateFormat} onChange={set("dateFormat")}>
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          The time zone decides what counts as &quot;today&quot; for attendance, leave and the dates people see. Change it only if the
          workspace has really moved.
        </p>
      </section>

      {message && (
        <p role="alert" className="text-sm text-red-600">
          {message}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-green-700">
          {done}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Saving..." : "Save changes"}
      </button>
    </form>
  )
}