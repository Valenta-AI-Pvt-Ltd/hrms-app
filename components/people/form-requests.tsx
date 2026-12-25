"use client"

import { useState, useTransition } from "react"
import { FileText, Laptop, Plane, Receipt } from "lucide-react"
import { approveRelatedForm, rejectRelatedForm } from "@/server/actions/related-forms"
import { cardCls, DecisionBar, RequestHead } from "@/components/people/profile-requests"
import type { Line } from "@/lib/related-forms"
import type { FormRequestRow } from "@/server/related-forms"

const FAILED = "Could not reach the server. Check your connection and try again."

/** For HR: take home, travel and expense requests, decided one by one. */
export function FormRequests({ rows, orgSlug }: { rows: FormRequestRow[]; orgSlug: string }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <section aria-label="Forms" className="space-y-3">
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`rounded-xl border px-4 py-2.5 text-sm ${message.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>
          {message.text}
        </p>
      )}
      {rows.map((r) => (
        <FormRequest key={`${r.id}:${r.version}`} row={r} orgSlug={orgSlug} onDone={setMessage} />
      ))}
    </section>
  )
}

function EntryLines({ lines, children }: { lines: Line[]; children?: React.ReactNode }) {
  return (
    <dl className="grid gap-2.5 text-sm sm:grid-cols-2">
      {lines.map((l) => (
        <div key={l.label} className={`min-w-0 rounded-xl border border-line px-3.5 py-2.5 ${l.wide ? "sm:col-span-2" : ""}`}>
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{l.label}</dt>
          <dd className="mt-0.5 whitespace-pre-line break-words font-medium text-ink">{l.value}</dd>
        </div>
      ))}
      {children}
    </dl>
  )
}

/** An icon and colour for each kind of form, by its name. */
const kindLook = (what: string) =>
  /travel/i.test(what) ? { icon: Plane, tone: "bg-violet-50 text-violet-700" }
  : /expense/i.test(what) ? { icon: Receipt, tone: "bg-amber-50 text-amber-800" }
  : { icon: Laptop, tone: "bg-brand-tint text-brand" }

function FormRequest({ row: r, orgSlug, onDone }: { row: FormRequestRow; orgSlug: string; onDone: (m: { ok: boolean; text: string }) => void }) {
  const [pending, start] = useTransition()
  const target = { id: r.id, version: r.version }
  const run = (action: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const res = await action().catch(() => ({ ok: false, message: FAILED }))
      onDone({ ok: res.ok, text: `${r.name}: ${res.message ?? "Something went wrong"}` })
    })

  return (
    <article aria-label={`${r.what} from ${r.name}`} className={cardCls}>
      <RequestHead orgSlug={orgSlug} employeeId={r.employeeId} name={r.name} image={r.image} code={r.employeeCode} sentOn={r.sentOn} kind={r.what} {...kindLook(r.what)} />
      <div className="p-4 sm:px-5">
        <EntryLines lines={r.lines}>
          {r.files.length > 0 && (
            <div className="min-w-0 rounded-xl border border-line px-3.5 py-2.5 sm:col-span-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">Files</dt>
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
