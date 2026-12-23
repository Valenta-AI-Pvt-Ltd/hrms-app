"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { updateEmployee, updateMyDetails } from "@/server/actions/employee-edit"

import { LIST_NAMES, type ListInput, type ListName, type Row } from "@/lib/profile-fields"
import { REQUEST_FIELDS } from "@/lib/profile-request"
import { PaymentInputs } from "@/components/people/payment"
import type { Payment } from "@/lib/payment-fields"
import { fromFormList, inputCls, ListInputs, ProfileInput, ProfileInputs, toFormList, type Option } from "@/components/people/profile-inputs"

export type EditValues = {
  firstName: string
  lastName: string
  employeeCode: string
  designation: string
  grade: string
  employmentType: string
  gender: string
  departmentId: string
  locationId: string
  managerId: string
  joinDate: string
  dateOfBirth: string
  phone: string
  personalEmail: string
  maritalStatus: string
  employeeRole: string
  companyName: string
  workMode: string
  workLocation: string
  shiftTimings: string
  serviceLine: string
  serviceRegion: string
  aboutMe: string
}

const TYPES = [
  ["FULL_TIME", "Full time"],
  ["PART_TIME", "Part time"],
  ["CONTRACT", "Contract"],
  ["INTERN", "Intern"],
  ["CONSULTANT", "Consultant"],
]

const primaryBtn = "h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50"
const cancelBtn =
  "inline-flex h-10 items-center rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-ink"

function Field({ label, required = false, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="text-muted">{label}{required && <RequiredMark />}</span>
      {children}
    </label>
  )
}

const APPROVAL = "HR approves changes here before they show on your profile"

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-white">
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        {note && <p className="text-xs text-muted">{note}</p>}
      </div>
      <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">{children}</div>
    </section>
  )
}

export type PaymentState = { values: Payment; problem: string | null }

type ChangeEvt = React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>

// HR roles: the full record.
export function EditEmployeeForm({
  orgSlug,
  employeeId,
  initial,
  profile: initialProfile,
  lists: initialLists,
  payment,
  departments,
  locations,
  managers,
}: {
  orgSlug: string
  employeeId: string
  initial: EditValues
  profile: Record<string, string>
  lists: Record<ListName, Row[]>
  payment: PaymentState
  departments: Option[]
  locations: Option[]
  managers: Option[]
}) {
  const router = useRouter()
  const [form, setForm] = useState<EditValues>(initial)
  const [profile, setProfile] = useState(initialProfile)
  const [lists, setLists] = useState(() => ({
    workExperience: toFormList(initialLists.workExperience),
    education: toFormList(initialLists.education),
    dependents: toFormList(initialLists.dependents),
  }))
  const [newPayment, setNewPayment] = useState<Payment>({})
  const [message, setMessage] = useState("")
  const [pending, start] = useTransition()
  const back = `/${orgSlug}/people/${employeeId}`

  const set = (k: keyof EditValues) => (e: ChangeEvt) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const extra = { values: profile, onChange: (k: string, v: string) => setProfile((p) => ({ ...p, [k]: v })), people: managers }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage("")
    start(async () => {
      const res = await updateEmployee(orgSlug, employeeId, {
        ...form,
        profile,
        lists: Object.fromEntries(LIST_NAMES.map((n) => [n, fromFormList(lists[n])])),
        payment: newPayment,
      })
      if (!res.ok) {
        setMessage(res.message ?? "Something went wrong")
        return
      }
      router.push(back)
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
      <Section title="Basics">
        <Field label="First name" required>
          <input className={inputCls} value={form.firstName} onChange={set("firstName")} maxLength={80} required />
        </Field>
        <Field label="Last name" required>
          <input className={inputCls} value={form.lastName} onChange={set("lastName")} maxLength={80} required />
        </Field>
        <Field label="Employee ID" required>
          <input className={inputCls} value={form.employeeCode} onChange={set("employeeCode")} maxLength={40} required />
        </Field>
        <Field label="Designation">
          <input className={inputCls} value={form.designation} onChange={set("designation")} maxLength={120} />
        </Field>
        <Field label="Level">
          <input className={inputCls} value={form.grade} onChange={set("grade")} maxLength={40} />
        </Field>
        <Field label="Employment type" required>
          <select className={inputCls} value={form.employmentType} onChange={set("employmentType")}>
            {TYPES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
      </Section>

      <Section title="Skill matrix">
        <ProfileInputs section="skills" {...extra} />
      </Section>

      <Section title="Place in the company">
        <Field label="Department">
          <select className={inputCls} value={form.departmentId} onChange={set("departmentId")}>
            <option value="">No department</option>
            {departments.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Location">
          <select className={inputCls} value={form.locationId} onChange={set("locationId")}>
            <option value="">No location</option>
            {locations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Reports to">
          <select className={inputCls} value={form.managerId} onChange={set("managerId")}>
            <option value="">No manager</option>
            {managers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Join date">
          <input type="date" className={inputCls} value={form.joinDate} onChange={set("joinDate")} />
        </Field>
      </Section>

      <Section title="Work">
        <Field label="Employee role">
          <input className={inputCls} value={form.employeeRole} onChange={set("employeeRole")} maxLength={80} />
        </Field>
        <Field label="Company name">
          <input className={inputCls} value={form.companyName} onChange={set("companyName")} maxLength={120} />
        </Field>
        <Field label="Work mode">
          <input className={inputCls} value={form.workMode} onChange={set("workMode")} maxLength={40} />
        </Field>
        <Field label="Work location">
          <input className={inputCls} value={form.workLocation} onChange={set("workLocation")} maxLength={120} />
        </Field>
        <Field label="Shift timings">
          <input className={inputCls} value={form.shiftTimings} onChange={set("shiftTimings")} maxLength={60} />
        </Field>
        <Field label="Service line">
          <input className={inputCls} value={form.serviceLine} onChange={set("serviceLine")} maxLength={120} />
        </Field>
        <Field label="Service region">
          <input className={inputCls} value={form.serviceRegion} onChange={set("serviceRegion")} maxLength={120} />
        </Field>
        <ProfileInputs section="work" {...extra} />
      </Section>

      <Section title="Employment dates">
        <ProfileInputs section="dates" {...extra} />
      </Section>

      <Section title="Personal">
        <Field label="Date of birth">
          <input type="date" className={inputCls} value={form.dateOfBirth} onChange={set("dateOfBirth")} />
        </Field>
        <Field label="Gender">
          <input className={inputCls} list="gender-list" value={form.gender} onChange={set("gender")} maxLength={20} />
          <datalist id="gender-list">
            <option value="Male" />
            <option value="Female" />
            <option value="Other" />
          </datalist>
        </Field>
        <Field label="Phone">
          <input type="tel" className={inputCls} value={form.phone} onChange={set("phone")} maxLength={40} />
        </Field>
        <Field label="Personal email">
          <input type="email" className={inputCls} value={form.personalEmail} onChange={set("personalEmail")} maxLength={254} />
        </Field>
        <Field label="Marital status">
          <input className={inputCls} value={form.maritalStatus} onChange={set("maritalStatus")} maxLength={40} />
        </Field>
        <ProfileInputs section="personal" {...extra} />
        <div className="sm:col-span-2">
          <Field label="About me">
            <textarea className={inputCls} rows={4} maxLength={2000} value={form.aboutMe} onChange={set("aboutMe")} />
          </Field>
        </div>
      </Section>

      <Section title="Summary">
        <ProfileInputs section="summary" {...extra} />
      </Section>

      {LIST_NAMES.map((n) => (
        <ListInputs key={n} name={n} list={lists[n]} onChange={(l) => setLists((all) => ({ ...all, [n]: l }))} />
      ))}

      <Section title="Payment details" note="Only HR and the person can see these">
        <PaymentInputs {...payment} touched={newPayment} onChange={setNewPayment} />
      </Section>

      {/* Stays in view, because the form is long */}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t border-line bg-page py-3">
        {message && (
          <p role="alert" className="w-full text-sm text-red-600">
            {message}
          </p>
        )}
        <button type="submit" disabled={pending} className={primaryBtn}>
          {pending ? "Saving..." : "Save changes"}
        </button>
        <Link href={back} className={cancelBtn}>
          Cancel
        </Link>
      </div>
    </form>
  )
}

// A person editing their own details. Some are saved straight away, the rest goes to HR first.
export function MyDetailsForm({
  orgSlug,
  employeeId,
  initial,
  profile: initialProfile,
  request,
  payment,
}: {
  orgSlug: string
  employeeId: string
  profile: Record<string, string>
  // what HR must approve, with a request that is already waiting on top
  request: { fields: Record<string, string>; lists: Record<ListName, ListInput> }
  payment: PaymentState
  initial: { phone: string; personalEmail: string; aboutMe: string }
}) {
  const router = useRouter()
  const [form, setForm] = useState(initial)
  const [profile, setProfile] = useState(initialProfile)
  // What was loaded, kept to see what the person touched
  const [loaded] = useState(() => ({
    fields: request.fields,
    lists: {
      workExperience: toFormList(request.lists.workExperience.rows, request.lists.workExperience.removed),
      education: toFormList(request.lists.education.rows, request.lists.education.removed),
      dependents: toFormList(request.lists.dependents.rows, request.lists.dependents.removed),
    },
  }))
  const [asked, setAsked] = useState(loaded.fields)
  const [lists, setLists] = useState(loaded.lists)
  const [newPayment, setNewPayment] = useState<Payment>({})
  const [message, setMessage] = useState("")
  const [pending, start] = useTransition()
  const back = `/${orgSlug}/people/${employeeId}`

  const set = (k: keyof typeof initial) => (e: ChangeEvt) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const extra = { values: profile, onChange: (k: string, v: string) => setProfile((p) => ({ ...p, [k]: v })), ownOnly: true }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage("")
    start(async () => {
      const res = await updateMyDetails(orgSlug, {
        ...form,
        profile,
        // Only what was touched, so a form opened earlier does not ask to undo a newer change
        request: {
          fields: Object.fromEntries(Object.entries(asked).filter(([k, v]) => v !== loaded.fields[k])),
          lists: Object.fromEntries(LIST_NAMES.filter((n) => lists[n] !== loaded.lists[n]).map((n) => [n, fromFormList(lists[n])])),
          payment: newPayment,
        },
      })
      if (!res.ok) {
        setMessage(res.message ?? "Something went wrong")
        return
      }
      router.push(back)
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
      <Section title="My details">
        <Field label="Phone">
          <input type="tel" className={inputCls} value={form.phone} onChange={set("phone")} maxLength={40} />
        </Field>
        <Field label="Personal email">
          <input type="email" className={inputCls} value={form.personalEmail} onChange={set("personalEmail")} maxLength={254} />
        </Field>
        <ProfileInputs section="personal" {...extra} />
        <div className="sm:col-span-2">
          <Field label="About me">
            <textarea className={inputCls} rows={4} maxLength={2000} value={form.aboutMe} onChange={set("aboutMe")} />
          </Field>
        </div>
      </Section>

      <Section title="Skill matrix">
        <ProfileInputs section="skills" {...extra} />
      </Section>

      <Section title="Personal details" note={APPROVAL}>
        {REQUEST_FIELDS.map((f) => (
          <ProfileInput key={f.key} field={f} value={asked[f.key] ?? ""} onChange={(v) => setAsked((a) => ({ ...a, [f.key]: v }))} />
        ))}
      </Section>

      {LIST_NAMES.map((n) => (
        <ListInputs key={n} name={n} note={APPROVAL} list={lists[n]} onChange={(l) => setLists((all) => ({ ...all, [n]: l }))} />
      ))}

      <Section title="Payment details" note={`${APPROVAL}. Only HR and you can see these.`}>
        <PaymentInputs {...payment} touched={newPayment} onChange={setNewPayment} />
      </Section>

      {/* Stays in view, because the form is long */}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t border-line bg-page py-3">
        {message && (
          <p role="alert" className="w-full text-sm text-red-600">
            {message}
          </p>
        )}
        <button type="submit" disabled={pending} className={primaryBtn}>
          {pending ? "Saving..." : "Save"}
        </button>
        <Link href={back} className={cancelBtn}>
          Cancel
        </Link>
      </div>
    </form>
  )
}