"use client"

import { useId, useState, useTransition, type FormEvent } from "react"
import { Check, ChevronDown, DoorOpen, FileBadge, FolderOpen, GraduationCap, Home, Laptop, Pencil, Plane, Plus, Receipt, Trash2, UserRound, type LucideIcon } from "lucide-react"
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
  "inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"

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
          <Block key="documents" title="Training document" icon={FileBadge}>
            <ul className="p-4 sm:px-5">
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

const iconBtn = "inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg transition-colors"

const FORM_ICON: Record<string, LucideIcon> = {
  asset: Laptop,
  assetTakeHome: Home,
  exitDetails: DoorOpen,
  training: GraduationCap,
  travelExpense: Receipt,
  travelRequest: Plane,
}

function Block({ title, icon: Icon = FolderOpen, count, waiting = 0, add, children }: { title: string; icon?: LucideIcon; count?: number; waiting?: number; add?: { label: string; onClick: () => void }; children: React.ReactNode }) {
  const [open, setOpen] = useState(true)
  const id = useId()
  return (
    <section aria-label={title} className="overflow-hidden rounded-2xl border border-brand-light/40 bg-white motion-safe:animate-rise">
      <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
            {title}
            {waiting > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">{waiting} waiting</span>}
          </h3>
          {count !== undefined && <p className="text-xs text-muted">{count === 0 ? "Nothing added yet" : `${count} ${count === 1 ? "record" : "records"}`}</p>}
        </div>
        {add && (
          <button
            type="button"
            aria-label={add.label}
            title={add.label}
            onClick={() => {
              setOpen(true)
              add.onClick()
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3 text-sm font-semibold text-white shadow-sm shadow-brand/25 hover:bg-brand-dark"
          >
            <Plus className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Add</span>
          </button>
        )}
        <button
          type="button"
          aria-label={`${open ? "Close" : "Open"} ${title}`}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className={`${iconBtn} h-9 w-9 text-muted hover:bg-page hover:text-ink`}
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>
      <div id={id} hidden={!open} className="border-t border-line bg-page/40">
        {children}
      </div>
    </section>
  )
}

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
  const canAdd = mayAdd(props, form)

  return (
    <Block
      title={spec.title}
      icon={FORM_ICON[form]}
      count={rows.length}
      waiting={rows.filter((r) => r.status === "PENDING").length}
      add={canAdd ? { label: `Add ${spec.one}`, onClick: () => begin("add") } : undefined}
    >
      {message && (
        <p role="status" className="mx-4 mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 sm:mx-5">
          <Check className="h-4 w-4" aria-hidden /> {message}
        </p>
      )}
      {task && (task.what === "add" || entry) && (
        <div className="p-4 sm:px-5">
          {task.what === "delete" ? (
            <DeleteEntry key={task.id} orgSlug={props.orgSlug} entry={entry!} hasFiles={!!file} onClose={finish} />
          ) : (
            <Editor key={task.id ?? "new"} {...props} entry={entry} onClose={finish} />
          )}
        </div>
      )}

      {rows.length === 0 ? (
        !task && (
          <div className="flex flex-col items-center px-6 py-8 text-center">
            <p className="text-sm text-muted">No {spec.title.toLowerCase()} records yet.</p>
            {canAdd && (
              <button type="button" onClick={() => begin("add")} className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-xl border border-brand-light/70 bg-white px-3.5 text-sm font-semibold text-brand hover:bg-brand-tint">
                <Plus className="h-4 w-4" aria-hidden /> Add {spec.one}
              </button>
            )}
          </div>
        )
      ) : (
        <ul className="space-y-3 p-4 sm:p-5">
          {rows.map((r) => {
            const name = entryName(r)
            const title = r.lines[0]?.value
            const rest = fields.slice(1)
            const st = r.status ? STATUS[r.status] : null
            return (
              <li key={r.id} aria-label={name} className="rounded-xl border border-line bg-white p-4 transition-shadow hover:shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {spec.prefix && <span className="rounded-md bg-ink px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-white">{r.code}</span>}
                      <p className="break-words text-[15px] font-semibold text-ink">{title ?? <Empty />}</p>
                      {spec.request && st && (
                        <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${st.cls}`}>
                          {r.status === "APPROVED" && <Check className="h-3 w-3" aria-hidden />}
                          {st.label}
                        </span>
                      )}
                    </div>
                    {r.decided && <p className="mt-0.5 text-xs text-muted">{r.decided}</p>}
                    {r.status === "REJECTED" && r.reason && <p className="mt-1 break-words text-sm text-red-700">Reason: {r.reason}</p>}
                  </div>
                  {canChange(r) && (
                    <div className="-mr-1 -mt-1 flex flex-shrink-0">
                      <button type="button" aria-label={`Edit ${name}`} title="Edit" onClick={() => begin("edit", r.id)} className={`${iconBtn} text-muted hover:bg-brand-tint hover:text-brand`}>
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                      <button type="button" aria-label={`Delete ${name}`} title="Delete" onClick={() => begin("delete", r.id)} className={`${iconBtn} text-muted hover:bg-red-50 hover:text-red-700`}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  )}
                </div>

                {rest.length > 0 && (
                  <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl bg-page/70 p-3 xl:grid-cols-3 3xl:grid-cols-4">
                    {rest.map((fl) => {
                      const v = r.lines.find((l) => l.label === fl.label)?.value
                      return (
                        <div key={fl.key} className={fl.type === "long" ? "col-span-2 xl:col-span-3 3xl:col-span-4" : undefined}>
                          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{fl.label}</dt>
                          <dd className={`mt-0.5 text-sm text-ink ${fl.type === "long" ? "whitespace-pre-line" : ""} break-words`}>{v ?? <Empty />}</dd>
                        </div>
                      )
                    })}
                  </dl>
                )}

                {file && (
                  <div className="mt-3 rounded-xl border border-dashed border-brand-light/70 px-3 py-2.5">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{file.label}</p>
                    <ul className="mt-1">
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
                  </div>
                )}

                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3 text-xs text-muted">
                  <span className="inline-flex items-center gap-1"><UserRound className="h-3.5 w-3.5" aria-hidden /> Added by <span className="font-medium text-ink">{r.added.by}</span> · {r.added.at}</span>
                  {r.modified && <span className="inline-flex items-center gap-1"><Pencil className="h-3 w-3" aria-hidden /> Changed by <span className="font-medium text-ink">{r.modified.by}</span> · {r.modified.at}</span>}
                </p>
              </li>
            )
          })}
        </ul>
      )}
    </Block>
  )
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
    <div role="group" aria-label={`Delete ${name}`} className="rounded-xl border border-red-200 bg-red-50/60 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 break-words">
          Delete <strong>{name}</strong>
          {hasFiles && " and its files"}? It cannot be brought back.
        </p>
        <button type="button" autoFocus disabled={pending} onClick={() => onClose()} className={btn}>
          Keep
        </button>
        <button type="button" disabled={pending} onClick={remove} className="h-10 rounded-xl bg-red-600 px-4 font-semibold text-white hover:bg-red-700 disabled:opacity-60">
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
    <form onSubmit={save} aria-label={`${entry ? "Edit" : "Add"} ${spec.one}`} className="rounded-2xl border border-brand-light/50 bg-white p-4 shadow-sm sm:p-5">
      <p className="mb-4 text-[15px] font-semibold text-ink">{entry ? "Edit" : "Add"} {spec.one}</p>
      {spec.fields.some((f) => f.required) && <p className="-mt-2 mb-4 text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>}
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
      <div className="mt-4 flex justify-end gap-2 border-t border-line pt-4">
        <button type="button" className={btn} disabled={pending} onClick={() => onClose()}>
          Cancel
        </button>
        <button type="submit" disabled={pending} className="h-10 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-sm shadow-brand/30 hover:bg-brand-dark disabled:opacity-60">
          {pending ? "Saving…" : needsApproval ? "Send to HR" : "Save"}
        </button>
      </div>
    </form>
  )
}
