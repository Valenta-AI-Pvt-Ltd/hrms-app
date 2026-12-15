"use client"

import { useState } from "react"
import { Printer } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import type { Line } from "@/lib/related-forms"
import type { PrintSection } from "@/server/profile-print"

type Props = { name: string; code: string; image: string | null; role: string; company: string; footer: string; sections: PrintSection[] }

/** The profile on paper. Sections that are not ticked are taken out, so they are never in the PDF. */
export function PrintProfile({ name, code, image, role, company, footer, sections }: Props) {
  const [off, setOff] = useState<string[]>([])
  const chosen = sections.filter((s) => !off.includes(s.key))
  const small = "rounded px-1 text-sm font-semibold text-brand hover:underline"

  return (
    <>
      <fieldset className="rounded-xl border border-line bg-white p-5 print:hidden">
        <legend className="sr-only">Sections to print</legend>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-ink">Print profile</h1>
            <p className="text-sm text-muted">Choose the sections. Only details that are filled in are printed.</p>
          </div>
          <button
            type="button"
            disabled={!chosen.length}
            onClick={() => window.print()}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            <Printer className="h-4 w-4" aria-hidden /> Print or save as PDF
          </button>
        </div>
        <div className="mt-4 grid gap-x-4 gap-y-1 sm:grid-cols-3">
          {sections.map((s) => (
            <label key={s.key} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand"
                checked={!off.includes(s.key)}
                onChange={(e) => setOff(e.target.checked ? off.filter((k) => k !== s.key) : [...off, s.key])}
              />
              {s.title}
            </label>
          ))}
        </div>
        <div className="mt-2 flex gap-3">
          <button type="button" className={small} onClick={() => setOff([])}>
            Select all
          </button>
          <button type="button" className={small} onClick={() => setOff(sections.map((s) => s.key))}>
            Select none
          </button>
        </div>
      </fieldset>

      <article aria-label="Profile to print" className="rounded-xl border border-line bg-white p-6 text-ink sm:p-8 print:border-0 print:p-0">
        <header className="flex items-center gap-4 border-b-2 border-ink pb-4">
          <Avatar name={name} image={image} className="h-16 w-16 rounded-xl text-lg" />
          <div className="min-w-0 flex-1">
            <p className="break-words text-xl font-bold">{name}</p>
            <p className="text-sm text-muted">{[code, role].filter(Boolean).join(" · ")}</p>
          </div>
          <p className="max-w-[40%] text-right text-sm font-semibold">{company}</p>
        </header>
        {chosen.map((s) => (
          <section key={s.key} aria-label={s.title} className="mt-5">
            <h2 className="break-after-avoid border-b border-line pb-1 text-[15px] font-bold">{s.title}</h2>
            <Lines lines={s.lines} />
            {s.entries.map((e, i) => (
              <div key={i} className="mt-2 break-inside-avoid border-b border-line pb-2 last:border-b-0">
                <h3 className="break-words text-sm font-semibold">{e.title}</h3>
                <Lines lines={e.lines} />
              </div>
            ))}
          </section>
        ))}
        <footer className="mt-6 border-t border-line pt-3 text-xs text-muted">{footer}</footer>
      </article>
    </>
  )
}

function Lines({ lines }: { lines: Line[] }) {
  if (!lines.length) return null
  return (
    <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2 print:grid-cols-2">
      {lines.map((l, i) => (
        <div key={i} className={`min-w-0 break-inside-avoid ${l.wide ? "sm:col-span-2 print:col-span-2" : ""}`}>
          <dt className="text-xs text-muted">{l.label}</dt>
          <dd className="whitespace-pre-line break-words font-medium">{l.value}</dd>
        </div>
      ))}
    </dl>
  )
}
