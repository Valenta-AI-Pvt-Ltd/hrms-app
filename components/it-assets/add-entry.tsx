"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { Plus } from "lucide-react"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { ASSET_NAMES } from "@/lib/it-assets"
import { DOCUMENT_ACCEPT, MAX_DOCUMENT_BYTES, TOO_LARGE } from "@/lib/document-types"
import { addAgreement } from "@/server/actions/it-assets"
import { saveRelatedForm } from "@/server/actions/related-forms"
import { Field, fieldCls, FormButtons, mainBtn, Panel, Saved } from "./panel"
import { PersonPicker, type Picked } from "./person-picker"

const openBtn = `${mainBtn} inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap sm:flex-none`
const areaCls = `${fieldCls} h-auto py-2`
const NOBODY = { ok: false, message: "Choose the employee from the list" }

function AssetField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [kind, setKind] = useState((ASSET_NAMES as readonly string[]).includes(value) ? value : "Other")
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={<>Asset<RequiredMark /></>}>
        <select
          value={kind}
          onChange={(e) => {
            setKind(e.target.value)
            onChange(e.target.value === "Other" ? "" : e.target.value)
          }}
          className={fieldCls}
        >
          {ASSET_NAMES.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </Field>
      {kind === "Other" && (
        <Field label={<>Name of the asset<RequiredMark /></>}>
          <input required maxLength={160} value={value} onChange={(e) => onChange(e.target.value)} className={fieldCls} />
        </Field>
      )}
    </div>
  )
}

/** Only HR. */
export function AddAgreement({ orgSlug }: { orgSlug: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={openBtn}><Plus className="h-4 w-4" aria-hidden /> Add agreement</button>
      {open && <AgreementForm orgSlug={orgSlug} onClose={() => setOpen(false)} />}
    </>
  )
}

async function uploadSigned(file: File, employeeId: string, formId: string): Promise<{ ok: boolean; message?: string }> {
  const form = new FormData()
  form.set("employeeId", employeeId)
  form.set("type", "asset_agreement")
  form.set("formId", formId)
  form.set("file", file)
  try {
    return await (await fetch("/api/documents", { method: "POST", body: form })).json()
  } catch {
    return { ok: false, message: "Could not reach the server." }
  }
}

function AgreementForm({ orgSlug, onClose }: { orgSlug: string; onClose: () => void }) {
  const router = useRouter()
  const { pending, message, run } = useRun()
  const [person, setPerson] = useState<Picked>(null)
  const [asset, setAsset] = useState("Laptop")
  const [v, setV] = useState({ agreementStartDate: "", returnDate: "", additionalRequirement: "" })
  const [file, setFile] = useState<File | null>(null)
  const [done, setDone] = useState("")
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })

  async function save() {
    if (!person) return NOBODY
    if (file && file.size > MAX_DOCUMENT_BYTES) return { ok: false, message: TOO_LARGE }
    const r = await addAgreement(orgSlug, person.id, { assetName: asset, ...v })
    if (!r.ok || !r.id) return r
    let text = r.message ?? "Agreement added."
    if (file) {
      const sent = await uploadSigned(file, person.id, r.id)
      // The agreement is already saved, so the form closes: saving again would add it twice
      if (!sent.ok) text += ` But the file was not saved. ${sent.message ?? ""} You can add it on the employee's profile, under Asset.`
      router.refresh()
    }
    setDone(text)
    return { ok: true, message: text }
  }

  return (
    <Panel title="Add agreement" busy={pending} onClose={onClose}>
      {done ? (
        <Saved text={done} onClose={onClose} />
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            run(save)
          }}
        >
          <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
          <PersonPicker label="Employee" placeholder="Type a name" value={person} onChange={setPerson} required />
          <AssetField value={asset} onChange={setAsset} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={<>Agreement start date<RequiredMark /></>}>
              <input type="date" required value={v.agreementStartDate} onChange={set("agreementStartDate")} className={fieldCls} />
            </Field>
            <Field label="Return date">
              <input type="date" min={v.agreementStartDate || undefined} value={v.returnDate} onChange={set("returnDate")} className={fieldCls} />
            </Field>
          </div>
          <Field label="Extra needs (optional)">
            <textarea rows={2} maxLength={1000} value={v.additionalRequirement} onChange={set("additionalRequirement")} className={areaCls} />
          </Field>
          <Field label="Signed agreement (PDF, up to 10 MB)">
            <input
              type="file"
              accept={DOCUMENT_ACCEPT}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="mt-1.5 block w-full text-sm font-normal text-muted file:mr-3 file:h-10 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-gray-300 file:bg-white file:px-4 file:text-sm file:font-semibold file:text-ink"
            />
          </Field>
          <RunMessage message={message} onlyErrors />
          <FormButtons pending={pending} label="Add agreement" onClose={onClose} />
        </form>
      )}
    </Panel>
  )
}

type TakeHomeProps = { orgSlug: string; me: Picked; isHr: boolean; today: string }

/** Employees log their own and HR approves it. HR can also log one for somebody else. */
export function LogTakeHome(props: TakeHomeProps) {
  const [open, setOpen] = useState(false)
  if (!props.me && !props.isHr) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={openBtn}><Plus className="h-4 w-4" aria-hidden /> Log take-home</button>
      {open && <TakeHomeForm {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

function TakeHomeForm({ orgSlug, me, isHr, today, onClose }: TakeHomeProps & { onClose: () => void }) {
  const { pending, message, run } = useRun()
  const [person, setPerson] = useState<Picked>(me)
  const [asset, setAsset] = useState("Laptop")
  const [issueDate, setIssueDate] = useState(today)
  const [purpose, setPurpose] = useState("")
  const [done, setDone] = useState("")

  async function save() {
    if (!person) return NOBODY
    const r = await saveRelatedForm(orgSlug, { employeeId: person.id, form: "assetTakeHome" }, { assetName: asset, issueDate, purpose })
    if (r.ok) setDone(r.message === "Saved" ? "Take-home pass logged." : "Take-home pass logged and sent to HR for approval.")
    return r
  }

  return (
    <Panel title="Log take-home" busy={pending} onClose={onClose}>
      {done ? (
        <Saved text={done} onClose={onClose} />
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            run(save)
          }}
        >
          <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
          {isHr ? <PersonPicker label="Employee" placeholder="Type a name" value={person} onChange={setPerson} required /> : <p className="text-sm text-muted">For {me?.name}</p>}
          <AssetField value={asset} onChange={setAsset} />
          <Field label={<>Taken home on<RequiredMark /></>}>
            <input type="date" required value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className={fieldCls} />
          </Field>
          <Field label={<>Purpose<RequiredMark /></>}>
            <textarea required rows={2} maxLength={1000} value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="For example: work from home" className={areaCls} />
          </Field>
          <p className="text-[13px] text-muted">Everyone in the company can see this pass and its purpose.</p>
          <RunMessage message={message} onlyErrors />
          <FormButtons pending={pending} label="Log take-home" onClose={onClose} />
        </form>
      )}
    </Panel>
  )
}
