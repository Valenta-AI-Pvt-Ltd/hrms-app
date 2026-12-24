"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useDisplay } from "@/components/display-provider"
import { Field, fieldCls, mainBtn, Panel, plainBtn, Saved } from "@/components/it-assets/panel"
import { PersonPicker, type Picked } from "@/components/it-assets/person-picker"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { DOCUMENT_ACCEPT } from "@/lib/document-types"
import { CATEGORIES, FILE_TOO_LARGE, MAX_FILE_BYTES, MAX_SOLUTION, MAX_TEXT, NOT_SET, PRIORITIES, wallTime } from "@/lib/hr-desk"
import type { MyLine } from "@/server/hr-desk"
import { RequiredMark } from "@/components/ui/required-mark"

type Props = { orgSlug: string; me: MyLine; isHr: boolean }

/** Everybody raises their own requests. HR can also raise one for somebody else. */
export function RaiseRequest(props: Props) {
  const [open, setOpen] = useState(false)
  if (!props.me && !props.isHr) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${mainBtn} flex-1 whitespace-nowrap sm:flex-none`}>Raise a request</button>
      {open && <RequestForm {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

function RequestForm({ orgSlug, me, isHr, onClose }: Props & { onClose: () => void }) {
  const router = useRouter()
  const { timeZone } = useDisplay()
  const { pending, message, run } = useRun()
  const empty = () => ({ raisedAt: wallTime(timeZone, new Date()), category: "", description: "", proposedSolution: "", priority: "" })
  const [person, setPerson] = useState<Picked>(me)
  const [v, setV] = useState(empty)
  const [isPrivate, setPrivate] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [done, setDone] = useState("")
  const [sent, setSent] = useState(0) // a new number empties the file field
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })

  async function save() {
    if (!person) return { ok: false, message: "Choose the employee from the list" }
    if (file && file.size > MAX_FILE_BYTES) return { ok: false, message: FILE_TOO_LARGE }
    const form = new FormData()
    for (const [k, x] of Object.entries({ orgSlug, employeeId: person.id, ...v, isPrivate: isPrivate ? "yes" : "no" })) form.set(k, x)
    if (file) form.set("file", file)
    return (await (await fetch("/api/hr-requests", { method: "POST", body: form })).json()) as { ok: boolean; message?: string }
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const another = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "another"
    run(save, () => {
      router.refresh()
      if (!another) return setDone("Your request was sent to HR.")
      setV(empty())
      setPrivate(false)
      setFile(null)
      setSent((n) => n + 1)
    })
  }

  return (
    <Panel title="HR support request" busy={pending} onClose={onClose}>
      {done ? (
        <Saved text={done} onClose={onClose} />
      ) : (
        <form className="space-y-4" onSubmit={submit}>
          <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
          {isHr ? (
            <PersonPicker label="Employee" placeholder="Type a name" value={person} onChange={setPerson} required />
          ) : (
            <p className="text-sm text-ink">
              <span className="font-semibold">{me?.name}</span> <span className="text-muted">#{me?.code}</span>
            </p>
          )}
          {me && person?.id === me.id && <p className="text-[13px] text-muted">Reporting to: {me.manager ?? "nobody"}</p>}
          <Field label={<>Date and time<RequiredMark /></>}>
            <input type="datetime-local" required value={v.raisedAt} onChange={set("raisedAt")} className={fieldCls} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={<>HR category<RequiredMark /></>}>
              <select required value={v.category} onChange={set("category")} className={fieldCls}>
                <option value="">Select</option>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Priority level">
              <select value={v.priority} onChange={set("priority")} className={fieldCls}>
                <option value="">{NOT_SET}</option>
                {PRIORITIES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={<>Description<RequiredMark /></>}>
            <textarea required minLength={5} maxLength={MAX_TEXT} rows={4} value={v.description} onChange={set("description")} className={`${fieldCls} h-auto py-2`} />
          </Field>
          <Field label="Proposed solution (if any)">
            <input maxLength={MAX_SOLUTION} value={v.proposedSolution} onChange={set("proposedSolution")} className={fieldCls} />
          </Field>
          <Field label="Attachment (PDF, JPG, PNG or Word, up to 5 MB)">
            <input
              key={sent}
              type="file"
              accept={DOCUMENT_ACCEPT}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="mt-1.5 block w-full text-sm font-normal text-muted file:mr-3 file:h-10 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-gray-300 file:bg-white file:px-4 file:text-sm file:font-semibold file:text-ink"
            />
          </Field>
          <label className="flex items-start gap-2.5 rounded-xl border border-line bg-page/60 p-3 text-sm text-ink">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand" />
            <span>
              <span className="font-semibold">Private to HR</span>
              <span className="block text-[13px] text-muted">{isPrivate ? "Only HR and the employee can see this request." : "HR, the employee and their managers can see this request."}</span>
            </span>
          </label>
          <RunMessage message={message} />
          <div className="flex flex-wrap gap-2.5">
            <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Sending…" : "Submit"}</button>
            <button type="submit" value="another" disabled={pending} className={plainBtn}>Submit and new</button>
            <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
          </div>
        </form>
      )}
    </Panel>
  )
}
