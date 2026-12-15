"use client"

import { useState, useTransition, type FormEvent } from "react"
import { ChevronRight, Pencil, Plus, Trash2 } from "lucide-react"
import { deleteRelatedForm, saveRelatedForm } from "@/server/actions/related-forms"
import { DocumentTypeRow } from "@/components/people/documents"
import { EntryLines } from "@/components/people/form-requests"
import { inputCls, ProfileInput } from "@/components/people/profile-inputs"
import { documentType, TRAINING_DOCUMENT } from "@/lib/document-types"
import { FORM_NAMES, mayAdd, mayChange, RELATED_FORMS, type FormField, type FormName } from "@/lib/related-forms"
import type { DocumentRow } from "@/server/documents"
import type { EntryRow } from "@/server/related-forms"

const FAILED = "Could not reach the server. Check your connection and try again."
const btn =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"

const STATUS = {
  PENDING: { label: "Waiting for HR", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  APPROVED: { label: "Approved", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  REJECTED: { label: "Rejected", cls: "bg-red-50 text-red-700 ring-red-200" },
  WITHDRAWN: { label: "Withdrawn", cls: "bg-gray-50 text-gray-600 ring-gray-200" },
}

type Props = {
  orgSlug: string
  employeeId: string
  rows: EntryRow[] // of all forms
  documents: DocumentRow[]
  isHr: boolean
  isSelf: boolean
  canUpload: boolean
  currency: string // of the workspace, filled in for a new amount
}

/** Assets, exit, training and travel: each form folds open to its entries. */
export function RelatedForms(props: Props) {
  const training = props.documents.filter((d) => d.type === TRAINING_DOCUMENT.key)
  return (
    <div className="-my-2 divide-y divide-line">
      {FORM_NAMES.flatMap((form) => [
        <FormBlock key={form} {...props} form={form} />,
        form === "training" && (
          <Fold key="documents" title="Training document" count={training.length}>
            <ul>
              <DocumentTypeRow
                type={TRAINING_DOCUMENT}
                orgSlug={props.orgSlug}
                employeeId={props.employeeId}
                rows={training}
                canUpload={props.canUpload}
                canDelete={props.isHr}
              />
            </ul>
          </Fold>
        ),
      ])}
    </div>
  )
}

function Fold({ title, count, waiting = 0, children }: { title: string; count: number; waiting?: number; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg py-3 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 flex-shrink-0 text-muted transition-transform group-open:rotate-90" aria-hidden />
        {title}
        <span className="rounded-full bg-page px-2 py-0.5 text-xs font-semibold text-muted">{count}</span>
        {waiting > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">{waiting} waiting</span>}
      </summary>
      <div className="space-y-3 pb-4">{children}</div>
    </details>
  )
}

function FormBlock(props: Props & { form: FormName }) {
  const { form } = props
  const spec = RELATED_FORMS[form]
  const rows = props.rows.filter((r) => r.form === form)
  const [adding, setAdding] = useState(false)
  const [message, setMessage] = useState("")
  const close = (saved = "") => {
    setAdding(false)
    setMessage(saved)
  }
  return (
    <Fold title={spec.title} count={rows.length} waiting={rows.filter((r) => r.status === "PENDING").length}>
      {message && (
        <p role="status" className="text-sm text-emerald-700">
          {message}
        </p>
      )}
      {adding && <Editor {...props} onClose={close} />}
      {!adding && mayAdd(props, form) && (
        <button type="button" className={btn} onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" aria-hidden /> Add {spec.one}
        </button>
      )}
      {rows.length === 0 && !adding && <p className="text-sm text-muted">Nothing added yet.</p>}
      {rows.map((r) => (
        <Entry key={r.id} {...props} entry={r} onMessage={setMessage} />
      ))}
    </Fold>
  )
}

function Entry({ entry: r, onMessage, ...props }: Props & { form: FormName; entry: EntryRow; onMessage: (m: string) => void }) {
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view")
  const [error, setError] = useState("")
  const [pending, start] = useTransition()
  const spec = RELATED_FORMS[r.form]
  const canChange = mayChange(props, r.form, r.status)
  const file = spec.file ? documentType(spec.file) : undefined
  const [title, ...lines] = r.lines
  const name = [r.code, title?.value].filter(Boolean).join(" · ")

  if (mode === "edit")
    return (
      <Editor
        {...props}
        entry={r}
        onClose={(saved) => {
          setMode("view")
          if (saved) onMessage(saved)
        }}
      />
    )

  const remove = () =>
    start(async () => {
      setError("")
      const res = await deleteRelatedForm(props.orgSlug, { id: r.id, version: r.version }).catch(() => ({ ok: false, message: FAILED }))
      if (res.ok) onMessage(`${name}: deleted`)
      else setError(res.message ?? "Something went wrong")
    })

  return (
    <article aria-label={name} className="rounded-xl border border-line p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-[15px] font-semibold text-ink">{name}</p>
          {r.status && (
            <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS[r.status].cls}`}>
              {STATUS[r.status].label}
            </span>
          )}
        </div>
        {canChange && (
          <div className="flex flex-shrink-0 gap-1">
            <button
              type="button"
              aria-label={`Edit ${name}`}
              title="Edit"
              onClick={() => setMode("edit")}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-ink"
            >
              <Pencil className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              aria-label={`Delete ${name}`}
              title="Delete"
              onClick={() => setMode("delete")}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
      </div>

      {mode === "delete" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <p className="flex-1">Delete this{file && " and its files"}? It cannot be brought back.</p>
          <button type="button" autoFocus disabled={pending} onClick={() => setMode("view")} className={btn}>
            Keep
          </button>
          <button type="button" disabled={pending} onClick={remove} className="h-9 rounded-lg bg-red-600 px-3 font-semibold text-white hover:bg-red-700 disabled:opacity-60">
            {pending ? "Deleting…" : "Delete"}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      {r.status === "REJECTED" && r.reason && <p className="mt-2 break-words text-sm text-red-700">Reason: {r.reason}</p>}

      <div className="mt-3">
        <EntryLines lines={lines} />
      </div>
      {file && (
        <ul className="mt-3 border-t border-line">
          <DocumentTypeRow
            type={file}
            formId={r.id}
            orgSlug={props.orgSlug}
            employeeId={props.employeeId}
            rows={props.documents.filter((d) => d.formId === r.id)}
            canUpload={props.canUpload && canChange}
            canDelete={props.isHr && canChange}
          />
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">{r.history.join(" · ")}</p>
    </article>
  )
}

function Editor(props: Props & { form: FormName; entry?: EntryRow; onClose: (saved?: string) => void }) {
  const { orgSlug, employeeId, form, rows, entry, currency, onClose } = props
  const spec = RELATED_FORMS[form]
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      spec.fields.map((f) => [f.key, entry ? (entry.values[f.key] ?? "") : f.key === "currency" && f.options?.includes(currency) ? currency : ""])
    )
  )
  const [error, setError] = useState("")
  const [pending, start] = useTransition()
  const needsApproval = spec.request && !(props.isHr && !props.isSelf)
  const file = spec.file ? documentType(spec.file) : undefined

  const save = (e: FormEvent) => {
    e.preventDefault()
    start(async () => {
      setError("")
      const where = { employeeId, form, id: entry?.id, version: entry?.version }
      const res = await saveRelatedForm(orgSlug, where, values).catch(() => ({ ok: false, message: FAILED }))
      if (res.ok) onClose(res.message)
      else setError(res.message ?? "Something went wrong")
    })
  }

  // A rejected trip is not offered, unless the expense already names it
  const optionsOf = (f: FormField) =>
    f.type === "travel"
      ? rows
          .filter((r) => r.form === "travelRequest" && (r.status !== "REJECTED" || r.code === values[f.key]))
          .map((r) => ({ value: r.code, label: `${r.code} · ${r.values.to}` }))
      : (f.options ?? []).map((o) => ({ value: o, label: o }))

  return (
    <form onSubmit={save} aria-label={`${entry ? "Edit" : "Add"} ${spec.one}`} className="rounded-xl border border-line bg-page p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {spec.fields.map((f) => {
          const set = (v: string) => setValues((all) => ({ ...all, [f.key]: v }))
          if (f.type !== "choice" && f.type !== "travel") return <ProfileInput key={f.key} field={f} value={values[f.key]} onChange={set} />
          return (
            <label key={f.key} className="block text-sm">
              <span className="text-muted">
                {f.label}
                {f.required && " *"}
              </span>
              <select className={inputCls} required={f.required} value={values[f.key]} onChange={(e) => set(e.target.value)}>
                <option value="">{f.required ? "Choose" : "None"}</option>
                {optionsOf(f).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          )
        })}
      </div>
      {(needsApproval || (file && !entry)) && (
        <p className="mt-3 text-xs text-muted">
          {needsApproval && "HR must approve this. "}
          {file && !entry && `Save first, then add the ${file.label.toLowerCase()}.`}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={btn} disabled={pending} onClick={() => onClose()}>
          Cancel
        </button>
        <button type="submit" disabled={pending} className="h-9 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60">
          {pending ? "Saving…" : needsApproval ? "Send to HR" : "Save"}
        </button>
      </div>
    </form>
  )
}
