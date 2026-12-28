"use client"

import { Plus, Trash2 } from "lucide-react"
import { blankRole, fromDrafts, toDrafts, WorkRolesInput, type RoleDraft } from "@/components/work-roles-input"
import { RequiredMark } from "@/components/ui/required-mark"
import { fieldsOf, MAX_ROWS, PROFILE_LISTS, type ListInput, type ListName, type ProfileSection, type Row } from "@/lib/profile-fields"

export type Option = { id: string; label: string }
export const inputCls = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-ink"

type InputProps = {
  field: { key: string; label: string; type: string; max: number; required?: boolean }
  value: string
  onChange: (v: string) => void
  people?: Option[]
}

export function ProfileInput({ field: f, value, onChange, people = [] }: InputProps) {
  const set = (e: { target: { value: string } }) => onChange(e.target.value)
  return (
    <label className={f.type === "long" ? "block text-sm sm:col-span-2" : "block text-sm"}>
      <span className="text-muted">
        {f.label}
        {f.required && <RequiredMark />}
      </span>
      {f.type === "long" ? (
        <textarea className={inputCls} rows={3} maxLength={f.max} value={value} onChange={set} />
      ) : f.type === "employee" ? (
        <select className={inputCls} value={value} onChange={set}>
          <option value="">Nobody</option>
          {people.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={f.type === "date" ? "date" : f.type === "phone" ? "tel" : "text"}
          className={inputCls}
          maxLength={f.type === "date" ? undefined : f.max}
          required={f.required}
          value={value}
          onChange={set}
        />
      )}
    </label>
  )
}

/** The extra details of one section. ownOnly: just the ones an employee may change. */
export function ProfileInputs({
  section,
  values,
  onChange,
  people,
  ownOnly = false,
}: {
  section: ProfileSection
  values: Record<string, string>
  onChange: (key: string, v: string) => void
  people?: Option[]
  ownOnly?: boolean
}) {
  return fieldsOf(section)
    .filter((f) => !ownOnly || f.own)
    .map((f) => <ProfileInput key={f.key} field={f} value={values[f.key] ?? ""} onChange={(v) => onChange(f.key, v)} people={people} />)
}

// key: for React only, because a new row has no id yet
export type FormRow = Row & { key: string }
export type FormList = { rows: FormRow[]; removed: string[] }

export const toFormList = (rows: Row[], removed: string[] = []): FormList => ({
  rows: rows.map((r, i) => ({ ...r, key: r.id ?? `new-${i}` })),
  removed,
})
export const fromFormList = (list: FormList): ListInput => ({
  removed: list.removed,
  rows: list.rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "key")) as Row),
})

/**
 * The roles a row starts with in the editor. A company saved before roles existed has its title, dates and
 * description on the row itself: they become its first role, so adding a role never loses them.
 */
export function rolesOf(row: Record<string, string | undefined>): RoleDraft[] {
  const drafts = toDrafts(row.roles ?? "")
  if (drafts.length) return drafts
  const { jobTitle = "", fromDate = "", toDate = "", description = "" } = row
  if (!jobTitle && !fromDate && !toDate && !description) return []
  return [{ ...blankRole(), jobTitle, fromDate, toDate, description }]
}

/** Add, change and take out rows, for example previous jobs. Nothing is saved until the form is. */
export function ListInputs({ name, list, onChange, note }: { name: ListName; list: FormList; onChange: (l: FormList) => void; note?: string }) {
  const { title, one } = PROFILE_LISTS[name]
  const fields = PROFILE_LISTS[name].fields.filter((f) => !f.derived) // worked out on save
  // A new company starts with one empty role to fill in
  const newRow = (): FormRow => ({
    key: crypto.randomUUID(),
    ...(fields.some((f) => f.type === "roles") ? { roles: JSON.stringify(fromDrafts([blankRole()])) } : {}),
  })
  const setCell = (row: FormRow, key: string, v: string) => onChange({ ...list, rows: list.rows.map((r) => (r === row ? ({ ...r, [key]: v } as FormRow) : r)) })
  return (
    <section className="rounded-2xl border border-line bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div>
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {note && <p className="text-xs text-muted">{note}</p>}
        </div>
        <button
          type="button"
          disabled={list.rows.length >= MAX_ROWS}
          onClick={() => onChange({ ...list, rows: [...list.rows, newRow()] })}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-ink hover:bg-page disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden /> Add {one}
        </button>
      </div>
      {list.rows.length === 0 && <p className="px-5 py-5 text-sm text-muted">Nothing added yet.</p>}
      {list.rows.map((row, i) => (
        <fieldset key={row.key} className="border-b border-line px-5 py-5 last:border-b-0">
          <legend className="sr-only">{`${title}, row ${i + 1}`}</legend>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold text-ink" aria-hidden>{i + 1}</span>
            <button
              type="button"
              aria-label={`Remove row ${i + 1} from ${title}`}
              onClick={() => onChange({ rows: list.rows.filter((r) => r !== row), removed: row.id ? [...list.removed, row.id] : list.removed })}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden /> Remove
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((f) =>
              f.type === "roles" ? (
                <WorkRolesInput
                  key={f.key}
                  format="day"
                  inputCls={inputCls}
                  company={row.companyName}
                  roles={rolesOf(row)}
                  onChange={(roles) => setCell(row, f.key, JSON.stringify(fromDrafts(roles)))}
                />
              ) : (
                <ProfileInput key={f.key} field={f} value={row[f.key] ?? ""} onChange={(v) => setCell(row, f.key, v)} />
              )
            )}
          </div>
        </fieldset>
      ))}
    </section>
  )
}
