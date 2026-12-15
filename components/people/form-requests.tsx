"use client"

import { useState, useTransition } from "react"
import { FileText } from "lucide-react"
import { approveRelatedForm, rejectRelatedForm } from "@/server/actions/related-forms"
import { DecisionBar, RequestHead } from "@/components/people/profile-requests"
import type { Line } from "@/lib/related-forms"
import type { FormRequestRow } from "@/server/related-forms"

const FAILED = "Could not reach the server. Check your connection and try again."

/** For HR: take home, travel and expense requests, decided one by one. */
export function FormRequests({ rows, orgSlug }: { rows: FormRequestRow[]; orgSlug: string }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <section aria-label="Forms" className="space-y-3">
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
      {rows.map((r) => (
        <FormRequest key={`${r.id}:${r.version}`} row={r} orgSlug={orgSlug} onDone={setMessage} />
      ))}
    </section>
  )
}

/** The details of one entry, also used on the profile. */
export function EntryLines({ lines, children }: { lines: Line[]; children?: React.ReactNode }) {
  return (
    <dl className="grid gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
      {lines.map((l) => (
        <div key={l.label} className={l.wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
          <dt className="text-xs font-medium text-muted">{l.label}</dt>
          <dd className="whitespace-pre-line break-words font-medium text-ink">{l.value}</dd>
        </div>
      ))}
      {children}
    </dl>
  )
}

function FormRequest({ row: r, orgSlug, onDone }: { row: FormRequestRow; orgSlug: string; onDone: (m: { ok: boolean; text: string }) => void }) {
  const [pending, start] = useTransition()
  const target = { id: r.id, version: r.version }
  const run = (action: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const res = await action().catch(() => ({ ok: false, message: FAILED }))
      onDone({ ok: res.ok, text: `${r.name}: ${res.message ?? "Something went wrong"}` })
    })

  return (
    <article aria-label={`${r.what} from ${r.name}`} className="rounded-xl border border-line bg-white">
      <RequestHead orgSlug={orgSlug} employeeId={r.employeeId} name={r.name} image={r.image} line={`${r.employeeCode} · ${r.what} · sent ${r.sentOn}`} />
      <div className="px-4 py-3">
        <EntryLines lines={r.lines}>
          {r.files.length > 0 && (
            <div className="min-w-0 sm:col-span-2">
              <dt className="text-xs font-medium text-muted">Files</dt>
              {r.files.map((f) => (
                <dd key={f.id}>
                  <a
                    href={`/api/documents/${f.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex max-w-full items-center gap-1.5 py-1 font-medium text-brand hover:underline"
                  >
                    <FileText className="h-4 w-4 flex-shrink-0" aria-hidden />
                    <span className="truncate">{f.name}</span>
                  </a>
                </dd>
              ))}
            </div>
          )}
        </EntryLines>
      </div>
      <DecisionBar
        mine={r.mine}
        pending={pending}
        onApprove={() => run(() => approveRelatedForm(orgSlug, target))}
        onReject={(reason) => run(() => rejectRelatedForm(orgSlug, target, reason))}
      />
    </article>
  )
}
