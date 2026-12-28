"use client"

import { useId, useState, useTransition, type FormEvent } from "react"
import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react"
import { deleteRelatedForm, saveRelatedForm } from "@/server/actions/related-forms"
import { DocumentTypeRow } from "@/components/people/documents"
import { inputCls, ProfileInput } from "@/components/people/profile-inputs"
import { RequiredMark } from "@/components/ui/required-mark"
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

/** Assets, exit, training and travel: one table for each form, all open. */
export function RelatedForms(props: Props) {
  const training = props.documents.filter((d) => d.type === TRAINING_DOCUMENT.key)
  return (
    <div className="space-y-4">
      {FORM_NAMES.flatMap((form) => [
        <FormTable key={form} {...props} form={form} />,
        form === "training" && (
          <Block key="documents" title="Training document">
            <ul className="px-4">
              <DocumentTypeRow
                type={TRAINING_DOCUMENT}
                orgSlug={props.orgSlug}
                employeeId={props.employeeId}
                rows={training}
                canUpload={props.canUpload}
                canDelete={props.isHr}
              />
            </ul>
          </Block>
        ),
      ])}
    </div>
  )
}

const iconBtn = "inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg"

function Block({ title, waiting = 0, add, children }: { title: string; waiting?: number; add?: { label: string; onClick: () => void }; children: React.ReactNode }) {
  const [open, setOpen] = useState(true)
  const id = useId()
  return (
    <section aria-label={title} className="overflow-hidden rounded-xl border border-line">
      <div className="flex items-center gap-1 py-1.5 pl-4 pr-2">
        <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
        {waiting > 0 && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">{waiting} waiting</span>}
        <span className="flex-1" />
        {add && (
          <button
            type="button"
            aria-label={add.label}
            title={add.label}
            onClick={() => {
              setOpen(true)
              add.onClick()
            }}
            className={`${iconBtn} text-brand hover:bg-brand-tint`}
          >
            <Plus className="h-5 w-5" aria-hidden />
          </button>
        )}
        <button
          type="button"
          aria-label={`${open ? "Close" : "Open"} ${title}`}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className={`${iconBtn} text-muted hover:bg-page`}
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>
      <div id={id} hidden={!open} className="border-t border-line">
        {children}
      </div>
    </section>
  )
}

const th = "whitespace-nowrap px-4 py-2.5 text-left text-xs font-semibold text-muted"
const td = "px-4 py-3"

function FormTable(props: Props & { form: FormName }) {
  const { form } = props
  const spec = RELATED_FORMS[form]
  const rows = props.rows.filter((r) => r.form === form)
  const [task, setTask] = useState<{ what: "add" | "edit" | "delete"; id?: string } | null>(null)
  const [message, setMessage] = useState("")
  const begin = (what: "add" | "edit" | "delete", id?: string) => {
    setMessage("")
    setTask({ what, id })
  }
  const finish = (done = "") => {
    setTask(null)
    setMessage(done)
  }
  const entry = rows.find((r) => r.id === task?.id)
  const file = spec.file ? documentType(spec.file) : undefined
  const fields = spec.fields.filter((f) => f.key !== "currency") // shown with the amount
  const canChange = (r: EntryRow) => mayChange(props, form, r.status)
  const actions = rows.some(canChange)

  return (
    <Block
      title={spec.title}
      waiting={rows.filter((r) => r.status === "PENDING").length}
      add={mayAdd(props, form) ? { label: `Add ${spec.one}`, onClick: () => begin("add") } : undefined}
    >
      {message && (
        <p role="status" className="px-4 py-3 text-sm text-emerald-700">
          {message}
        </p>
      )}
      {task && (task.what === "add" || entry) && (
        <div className="p-4">
          {task.what === "delete" ? (
            <DeleteEntry key={task.id} orgSlug={props.orgSlug} entry={entry!} hasFiles={!!file} onClose={finish} />
          ) : (
            <Editor key={task.id ?? "new"} {...props} entry={entry} onClose={finish} />
          )}
        </div>
      )}

      {/* Scrolls sideways inside the block, also with the keyboard */}
      <div role="region" aria-label={`${spec.title} table`} tabIndex={0} className="overflow-x-auto">
        <table className="w-full text-sm text-ink">
          <thead className="bg-page">
            <tr>
              {spec.prefix && <th scope="col" className={th}>{spec.title} ID</th>}
              {fields.map((f) => (
                <th key={f.key} scope="col" className={th}>{f.label}</th>
              ))}
              {spec.request && <th scope="col" className={th}>Approval</th>}
              {file && <th scope="col" className={th}>{file.label}</th>}
              {["Added by", "Added time", "Modified by", "Modified time"].map((h) => (
                <th key={h} scope="col" className={th}>{h}</th>
              ))}
              {actions && (
                <th scope="col" className="sticky right-0 bg-page px-2 before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-line before:content-['']">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => {
              const name = entryName(r)
              return (
                <tr key={r.id} aria-label={name} className="align-top">
                  {spec.prefix && <td className={`${td} whitespace-nowrap font-semibold`}>{r.code}</td>}
                  {fields.map((f) => (
                    <td key={f.key} className={`${td} ${CELL[f.type] ?? "whitespace-nowrap"}`}>
                      {r.lines.find((l) => l.label === f.label)?.value ?? <Empty />}
                    </td>
                  ))}
                  {spec.request && (
                    <td className={`${td} min-w-48`}>
                      {r.status && (
                        <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS[r.status].cls}`}>
                          {STATUS[r.status].label}
                        </span>
                      )}
                      {r.status === "REJECTED" && r.reason && <p className="mt-1 break-words text-red-700">Reason: {r.reason}</p>}
                      {r.decided && <p className="mt-1 text-xs text-muted">{r.decided}</p>}
                    </td>
                  )}
                  {file && (
                    <td className={`${td} min-w-72`}>
                      <ul>
                        <DocumentTypeRow
                          compact
                          type={file}
                          formId={r.id}
                          orgSlug={props.orgSlug}
                          employeeId={props.employeeId}
                          rows={props.documents.filter((d) => d.formId === r.id)}
                          canUpload={props.canUpload && canChange(r)}
                          canDelete={props.isHr && canChange(r)}
                        />
                      </ul>
                    </td>
                  )}
                  {[r.added.by, r.added.at, r.modified?.by, r.modified?.at].map((v, i) => (
                    <td key={i} className={`${td} whitespace-nowrap text-muted`}>{v ?? <Empty />}</td>
                  ))}
                  {actions && (
                    <td className="sticky right-0 bg-white px-2 py-1.5 before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-line before:content-['']">
                      {canChange(r) && (
                        <div className="flex">
                          <button type="button" aria-label={`Edit ${name}`} title="Edit" onClick={() => begin("edit", r.id)} className={`${iconBtn} text-muted hover:bg-page hover:text-ink`}>
                            <Pencil className="h-4 w-4" aria-hidden />
                          </button>
                          <button type="button" aria-label={`Delete ${name}`} title="Delete" onClick={() => begin("delete", r.id)} className={`${iconBtn} text-red-700 hover:bg-red-50`}>
                            <Trash2 className="h-4 w-4" aria-hidden />
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="px-4 py-4 text-center text-sm text-muted">No records were found.</p>}
    </Block>
  )
}

const CELL: Partial<Record<FormField["type"], string>> = {
  text: "min-w-36 max-w-64 break-words",
  long: "min-w-56 max-w-80 whitespace-pre-line break-words",
}
const Empty = () => <span className="text-gray-400">-</span>
const entryName = (r: EntryRow) => [r.code, r.lines[0]?.value].filter(Boolean).join(" · ")

function DeleteEntry({ orgSlug, entry, hasFiles, onClose }: { orgSlug: string; entry: EntryRow; hasFiles: boolean; onClose: (done?: string) => void }) {
  const [error, setError] = useState("")
  const [pending, start] = useTransition()
  const name = entryName(entry)
  const remove = () =>
    start(async () => {
      setError("")
      const res = await deleteRelatedForm(orgSlug, { id: entry.id, version: entry.version }).catch(() => ({ ok: false, message: FAILED }))
      if (res.ok) onClose(`${name}: deleted`)
      else setError(res.message ?? "Something went wrong")
    })
  return (
    <div role="group" aria-label={`Delete ${name}`} className="rounded-xl border border-line bg-page p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 break-words">
          Delete <strong>{name}</strong>
          {hasFiles && " and its files"}? It cannot be brought back.
        </p>
        <button type="button" autoFocus disabled={pending} onClick={() => onClose()} className={btn}>
          Keep
        </button>
        <button type="button" disabled={pending} onClick={remove} className="h-9 rounded-lg bg-red-600 px-3 font-semibold text-white hover:bg-red-700 disabled:opacity-60">
          {pending ? "Deleting…" : "Delete"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-red-600">
          {error}
        </p>
      )}
    </div>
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
      {spec.fields.some((f) => f.required) && <p className="mb-3 text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {spec.fields.map((f) => {
          const set = (v: string) => setValues((all) => ({ ...all, [f.key]: v }))
          if (f.type !== "choice" && f.type !== "travel") return <ProfileInput key={f.key} field={f} value={values[f.key]} onChange={set} />
          return (
            <label key={f.key} className="block text-sm">
              <span className="text-muted">
                {f.label}
                {f.required && <RequiredMark />}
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
