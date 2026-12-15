"use client"

import { useState, useTransition } from "react"
import { Bell, CalendarClock, Languages } from "lucide-react"
import { savePreferences } from "@/server/actions/preferences"
import { DATE_FORMATS, makeDisplay, type DateFormat } from "@/lib/display"
import { LANGUAGES } from "@/lib/languages"
import { NOTICE_TYPES } from "@/lib/notice-types"
import type { Preferences } from "@/lib/preferences"

const select =
  "mt-1.5 h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"

type Props = {
  orgSlug: string
  saved: Preferences
  companyTimeZone: string
  zones: { zone: string; label: string }[]
  now: string // for the example, so server and browser show the same
}

export function PreferencesForm({ orgSlug, saved, companyTimeZone, zones, now }: Props) {
  const [p, setP] = useState(saved)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [pending, start] = useTransition()
  const set = (change: Partial<Preferences>) => {
    setP((old) => ({ ...old, ...change }))
    setResult(null)
  }
  const example = (dateFormat: DateFormat) => makeDisplay({ companyTimeZone, timeZone: p.timeZone ?? companyTimeZone, dateFormat })

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    start(async () =>
      setResult(await savePreferences(orgSlug, p).catch(() => ({ ok: false, message: "Could not reach the server. Check your connection and try again." })))
    )
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <Section icon={Bell} title="Notifications" hint="What appears under the bell. A notification that is off does not appear on your Home page either.">
        <ul className="divide-y divide-line">
          {NOTICE_TYPES.map((t) => (
            <Switch
              key={t.key}
              label={t.label}
              hint={t.hint}
              on={!p.muted.includes(t.key)}
              onChange={(on) => set({ muted: on ? p.muted.filter((m) => m !== t.key) : [...p.muted, t.key] })}
            />
          ))}
          <Switch label="HR approvals" hint="Requests to approve, and the answer to your own. Always on." on disabled />
        </ul>
      </Section>

      <Section icon={CalendarClock} title="Time zone and date format" hint="For the dates and times you see. Leave and attendance days follow the company time zone.">
        <div className="grid gap-4 py-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-ink">
            Time zone
            <select className={select} value={p.timeZone ?? ""} onChange={(e) => set({ timeZone: e.target.value || null })}>
              <option value="">Same as the company ({companyTimeZone.replaceAll("_", " ")})</option>
              {zones.map((z) => (
                <option key={z.zone} value={z.zone}>
                  {z.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-ink">
            Date format
            <select className={select} value={p.dateFormat} onChange={(e) => set({ dateFormat: e.target.value as DateFormat })}>
              {DATE_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {example(f).on(now)}
                  {f.includes("MMM") ? "" : ` (${f.toUpperCase()})`}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm text-muted sm:col-span-2">
            Example: <span className="font-medium text-ink">{`${example(p.dateFormat).on(now)}, ${example(p.dateFormat).time(now)}`}</span>
          </p>
        </div>
      </Section>

      <Section icon={Languages} title="Language" hint="Your choice is saved. The app stays in English until translations are added.">
        <label className="block py-4 text-sm font-medium text-ink sm:w-1/2 sm:pr-2">
          Language
          <select className={select} value={p.language} onChange={(e) => set({ language: e.target.value })}>
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
      </Section>

      <div className="flex items-center justify-end gap-3">
        {result && (
          <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-emerald-700" : "text-red-700"}`}>
            {result.message}
          </p>
        )}
        <button type="submit" disabled={pending} className="h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
          {pending ? "Saving…" : "Save preferences"}
        </button>
      </div>
    </form>
  )
}

function Section({ icon: Icon, title, hint, children }: { icon: typeof Bell; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-xl border border-line bg-white">
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <Icon className="h-[18px] w-[18px] flex-shrink-0 text-brand" aria-hidden />
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          <p className="text-xs text-muted">{hint}</p>
        </div>
      </div>
      <div className="px-5">{children}</div>
    </section>
  )
}

function Switch({ label, hint, on, disabled = false, onChange }: { label: string; hint: string; on: boolean; disabled?: boolean; onChange?: (on: boolean) => void }) {
  return (
    <li>
      <label className={`flex items-center justify-between gap-4 py-3 ${disabled ? "" : "cursor-pointer"}`}>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-ink">{label}</span>
          <span className="block text-xs text-muted">{hint}</span>
        </span>
        <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} className="peer sr-only" aria-label={label} />
        <span
          aria-hidden
          className="relative h-6 w-11 flex-shrink-0 rounded-full bg-gray-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-brand peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2 peer-disabled:opacity-50"
        />
      </label>
    </li>
  )
}
