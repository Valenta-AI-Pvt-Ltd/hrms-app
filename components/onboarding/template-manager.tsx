"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronDown, ChevronUp, FileText, FolderPlus, Globe, Pencil, Plus, Sparkles, Star, Trash2 } from "lucide-react"
import { mainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { createDefaultTemplateAction, createTemplateAction, deleteTemplateAction, saveTemplateAction } from "@/server/actions/form-templates"
import { COUNTRIES, DEFAULT_SECTION, FIELD_TYPE_LABEL, FIELD_TYPES, MAX_SECTIONS, needsOptions, sectionNames, sectionOf, type FieldDraft, type FieldType, type TemplateDetail } from "@/lib/form-templates"
import { cn } from "@/lib/utils"
import { RequiredMark } from "@/components/ui/required-mark"

const ghostBtn = "inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-page disabled:opacity-50"
const field = "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand"

export function TemplateManager({ orgSlug, templates }: { orgSlug: string; templates: TemplateDetail[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(templates[0]?.id ?? null)
  const selected = templates.find((t) => t.id === selectedId) ?? null

  return (
    <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
      <TemplateList orgSlug={orgSlug} templates={templates} selectedId={selectedId} onSelect={setSelectedId} />
      <div>
        {selected ? (
          <TemplateEditor key={selected.id} orgSlug={orgSlug} template={selected} />
        ) : (
          <EmptyState orgSlug={orgSlug} onCreated={setSelectedId} />
        )}
      </div>
    </div>
  )
}

function EmptyState({ orgSlug, onCreated }: { orgSlug: string; onCreated: (id: string) => void }) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const useDefault = async () => {
    setPending(true); setError(null)
    const res = await createDefaultTemplateAction(orgSlug).catch(() => ({ ok: false, message: "Could not reach the server" }) as { ok: boolean; message?: string; id?: string })
    setPending(false)
    if (res.ok) { if (res.id) onCreated(res.id); router.refresh() } else setError(res.message ?? "Could not create the template")
  }
  return (
    <div className="rounded-2xl border border-dashed border-line bg-white p-10 text-center">
      <p className="text-sm text-muted">No templates yet. Start from a ready-made one and edit it, or build your own on the left.</p>
      <button type="button" disabled={pending} onClick={useDefault} className={cn(mainBtn, "mt-4 inline-flex items-center gap-1.5")}><Sparkles className="h-4 w-4" aria-hidden /> {pending ? "Creating…" : "Start from the default template"}</button>
      <RunMessage message={error ? { ok: false, text: error } : null} />
    </div>
  )
}

function TemplateList({ orgSlug, templates, selectedId, onSelect }: { orgSlug: string; templates: TemplateDetail[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const router = useRouter()
  const [name, setName] = useState("")
  const [adding, setAdding] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const create = async () => {
    const n = name.trim()
    if (!n) return
    setPending(true)
    setError(null)
    const res = await createTemplateAction(orgSlug, { name: n }).catch(() => ({ ok: false, message: "Could not reach the server" }) as { ok: boolean; message?: string; id?: string })
    setPending(false)
    if (res.ok) {
      setName("")
      setAdding(false)
      if ("id" in res && res.id) onSelect(res.id)
      router.refresh()
    } else {
      setError(res.message ?? "Could not create the template")
    }
  }

  const useDefault = async () => {
    setPending(true); setError(null)
    const res = await createDefaultTemplateAction(orgSlug).catch(() => ({ ok: false, message: "Could not reach the server" }) as { ok: boolean; message?: string; id?: string })
    setPending(false)
    if (res.ok) { if (res.id) onSelect(res.id); router.refresh() } else setError(res.message ?? "Could not create the template")
  }

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-line bg-white">
        <ul className="divide-y divide-line">
          {templates.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => onSelect(t.id)}
                className={cn("flex w-full flex-col items-start gap-0.5 px-4 py-3 text-left", t.id === selectedId ? "bg-page" : "hover:bg-page/60")}
              >
                <span className="flex w-full items-center gap-2 text-sm font-semibold text-ink">
                  {t.name}
                  {t.isDefault && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-label="Default" />}
                </span>
                <span className="flex items-center gap-2 text-xs text-muted">
                  <span className="inline-flex items-center gap-1"><Globe className="h-3 w-3" aria-hidden /> {t.country || "Any country"}</span>
                  <span className="inline-flex items-center gap-1"><FileText className="h-3 w-3" aria-hidden /> {t.fields.length} field{t.fields.length === 1 ? "" : "s"}</span>
                </span>
              </button>
            </li>
          ))}
          {templates.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">No templates yet.</li>}
        </ul>
      </div>

      {adding ? (
        <div className="space-y-2 rounded-2xl border border-line bg-white p-3">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} placeholder="Template name, e.g. India — full time" className={field} />
          <div className="flex gap-2">
            <button type="button" disabled={pending || !name.trim()} onClick={create} className={mainBtn}>{pending ? "Creating…" : "Create"}</button>
            <button type="button" onClick={() => { setAdding(false); setName("") }} className={ghostBtn}>Cancel</button>
          </div>
          <RunMessage message={error ? { ok: false, text: error } : null} />
        </div>
      ) : (
        <div className="space-y-2">
          <button type="button" onClick={() => setAdding(true)} className={cn(ghostBtn, "w-full justify-center")}><Plus className="h-4 w-4" aria-hidden /> New template</button>
          <button type="button" disabled={pending} onClick={useDefault} className="inline-flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-brand hover:underline disabled:opacity-50"><Sparkles className="h-3.5 w-3.5" aria-hidden /> {pending ? "Creating…" : "Add the default template"}</button>
          {!adding && <RunMessage message={error ? { ok: false, text: error } : null} />}
        </div>
      )}
    </div>
  )
}

function TemplateEditor({ orgSlug, template }: { orgSlug: string; template: TemplateDetail }) {
  const router = useRouter()
  const { pending, message, run } = useRun()
  const [name, setName] = useState(template.name)
  const [country, setCountry] = useState(template.country)
  const [description, setDescription] = useState(template.description)
  const [isDefault, setIsDefault] = useState(template.isDefault)
  const [fields, setFields] = useState<FieldDraft[]>(() => template.fields.map((f) => ({ ...f, section: sectionOf(f) })))
  const [sections, setSections] = useState<string[]>(() => {
    const s = sectionNames(template.fields.map((f) => ({ ...f, section: sectionOf(f) })))
    return s.length ? s : [DEFAULT_SECTION]
  })

  const setField = (idx: number, patch: Partial<FieldDraft>) => setFields((fs) => fs.map((f, j) => (j === idx ? { ...f, ...patch } : f)))
  const removeField = (idx: number) => setFields((fs) => fs.filter((_, j) => j !== idx))

  // Add a blank field at the end of a section's block, so each section stays contiguous.
  const addFieldTo = (section: string) => setFields((fs) => {
    const blank: FieldDraft = { label: "", type: "TEXT", required: false, options: [], help: "", section }
    let last = -1
    fs.forEach((f, i) => { if (sectionOf(f) === section) last = i })
    if (last === -1) return [...fs, blank]
    return [...fs.slice(0, last + 1), blank, ...fs.slice(last + 1)]
  })

  // Move a field up/down among the fields in its own section.
  const moveField = (idx: number, dir: -1 | 1) => setFields((fs) => {
    const section = sectionOf(fs[idx])
    const peers = fs.map((f, i) => i).filter((i) => sectionOf(fs[i]) === section)
    const at = peers.indexOf(idx)
    const swapWith = peers[at + dir]
    if (swapWith === undefined) return fs
    const next = [...fs]
    ;[next[idx], next[swapWith]] = [next[swapWith], next[idx]]
    return next
  })

  const addSection = () => setSections((ss) => {
    if (ss.length >= MAX_SECTIONS) return ss
    let n = ss.length + 1
    let candidate = `Section ${n}`
    while (ss.includes(candidate)) candidate = `Section ${++n}`
    return [...ss, candidate]
  })
  const renameSection = (oldName: string, next: string) => {
    const name = next
    setSections((ss) => ss.map((s) => (s === oldName ? name : s)))
    setFields((fs) => fs.map((f) => (sectionOf(f) === oldName ? { ...f, section: name } : f)))
  }
  const removeSection = (name: string) => {
    const count = fields.filter((f) => sectionOf(f) === name).length
    if (count > 0 && !confirm(`Remove the "${name}" section and its ${count} field${count === 1 ? "" : "s"}?`)) return
    setSections((ss) => (ss.length === 1 ? ss : ss.filter((s) => s !== name)))
    setFields((fs) => fs.filter((f) => sectionOf(f) !== name))
  }
  const moveSection = (name: string, dir: -1 | 1) => setSections((ss) => {
    const i = ss.indexOf(name)
    const j = i + dir
    if (j < 0 || j >= ss.length) return ss
    const next = [...ss]
    ;[next[i], next[j]] = [next[j], next[i]]
    return next
  })

  const save = () => {
    // Flatten section by section so saved field order follows the sections on screen.
    const ordered = sections.flatMap((s) => fields.filter((f) => sectionOf(f) === s))
    run(() => saveTemplateAction(orgSlug, template.id, { name, country, description }, ordered, isDefault), () => router.refresh())
  }
  const remove = () => {
    if (!confirm("Delete this template? Candidates' already-submitted answers are kept — only the template is removed.")) return
    run(() => deleteTemplateAction(orgSlug, template.id), () => router.refresh())
  }

  const totalFields = fields.length

  return (
    <div className="space-y-4 rounded-2xl border border-line bg-white p-5">
      <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink">Template name<RequiredMark /></span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink">Country</span>
          <select value={country} onChange={(e) => setCountry(e.target.value)} className={field}>
            <option value="">Any country</option>
            {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-ink">Description <span className="font-normal text-muted">(optional)</span></span>
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this template is for" className={field} />
      </label>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="h-4 w-4 rounded border-line" />
        Use this as the default template for new candidates
      </label>

      <div className="border-t border-line pt-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">Sections &amp; fields <span className="font-normal text-muted">({totalFields} field{totalFields === 1 ? "" : "s"})</span></h2>
          <button type="button" onClick={addSection} disabled={sections.length >= MAX_SECTIONS} className={ghostBtn}><FolderPlus className="h-4 w-4" aria-hidden /> Add section</button>
        </div>

        <div className="space-y-4">
          {sections.map((section, si) => {
            const items = fields.map((f, i) => ({ f, i })).filter((x) => sectionOf(x.f) === section)
            return (
              <SectionBlock
                key={section + si}
                section={section}
                canMoveUp={si > 0}
                canMoveDown={si < sections.length - 1}
                canRemove={sections.length > 1}
                onRename={(next) => renameSection(section, next)}
                onRemove={() => removeSection(section)}
                onMove={(dir) => moveSection(section, dir)}
                onAddField={() => addFieldTo(section)}
              >
                {items.length === 0 && <p className="rounded-lg border border-dashed border-line px-4 py-4 text-center text-xs text-muted">No fields in this section yet.</p>}
                <ul className="space-y-3">
                  {items.map(({ f, i }, pos) => (
                    <FieldRow
                      key={i}
                      f={f}
                      first={pos === 0}
                      last={pos === items.length - 1}
                      onChange={(patch) => setField(i, patch)}
                      onMove={(dir) => moveField(i, dir)}
                      onRemove={() => removeField(i)}
                    />
                  ))}
                </ul>
              </SectionBlock>
            )
          })}
        </div>
      </div>

      <RunMessage message={message} />

      <div className="flex items-center justify-between border-t border-line pt-4">
        <button type="button" onClick={remove} disabled={pending} className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-600 hover:underline disabled:opacity-50"><Trash2 className="h-4 w-4" aria-hidden /> Delete template</button>
        <button type="button" onClick={save} disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Save template"}</button>
      </div>
    </div>
  )
}

function SectionBlock({ section, canMoveUp, canMoveDown, canRemove, onRename, onRemove, onMove, onAddField, children }: {
  section: string; canMoveUp: boolean; canMoveDown: boolean; canRemove: boolean
  onRename: (next: string) => void; onRemove: () => void; onMove: (dir: -1 | 1) => void; onAddField: () => void; children: React.ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(section)
  const commit = () => { const n = draft.trim(); if (n) onRename(n); else setDraft(section); setEditing(false) }
  return (
    <div className="rounded-xl border border-line">
      <div className="flex items-center justify-between gap-2 rounded-t-xl border-b border-line bg-page/50 px-3 py-2">
        {editing ? (
          <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") { setDraft(section); setEditing(false) } }} className={cn(field, "max-w-[16rem] py-1")} />
        ) : (
          <button type="button" onClick={() => { setDraft(section); setEditing(true) }} className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink hover:text-brand" title="Rename section">
            {section} <Pencil className="h-3.5 w-3.5 text-muted" aria-hidden />
          </button>
        )}
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => onMove(-1)} disabled={!canMoveUp} className="rounded-lg border border-line p-1.5 text-muted hover:text-ink disabled:opacity-30" aria-label="Move section up"><ChevronUp className="h-4 w-4" aria-hidden /></button>
          <button type="button" onClick={() => onMove(1)} disabled={!canMoveDown} className="rounded-lg border border-line p-1.5 text-muted hover:text-ink disabled:opacity-30" aria-label="Move section down"><ChevronDown className="h-4 w-4" aria-hidden /></button>
          <button type="button" onClick={onRemove} disabled={!canRemove} className="rounded-lg border border-line p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-30" aria-label="Remove section"><Trash2 className="h-4 w-4" aria-hidden /></button>
        </div>
      </div>
      <div className="space-y-3 p-3">
        {children}
        <button type="button" onClick={onAddField} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"><Plus className="h-3.5 w-3.5" aria-hidden /> Add field to this section</button>
      </div>
    </div>
  )
}

function FieldRow({ f, first, last, onChange, onMove, onRemove }: {
  f: FieldDraft; first: boolean; last: boolean
  onChange: (patch: Partial<FieldDraft>) => void; onMove: (dir: -1 | 1) => void; onRemove: () => void
}) {
  return (
    <li className="rounded-xl border border-line bg-white p-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_11rem]">
        <input value={f.label} onChange={(e) => onChange({ label: e.target.value })} placeholder="Field label, e.g. 3-month salary slips" className={field} />
        <select value={f.type} onChange={(e) => onChange({ type: e.target.value as FieldType })} className={field}>
          {FIELD_TYPES.map((t) => <option key={t} value={t}>{FIELD_TYPE_LABEL[t].label}</option>)}
        </select>
      </div>

      {needsOptions(f.type) && <OptionsEditor options={f.options} onChange={(options) => onChange({ options })} />}

      <input value={f.help} onChange={(e) => onChange({ help: e.target.value })} placeholder="Help text (optional)" className={cn(field, "mt-2")} />

      <div className="mt-2 flex items-center justify-between">
        <label className="flex items-center gap-2 text-xs text-ink">
          <input type="checkbox" checked={f.required} onChange={(e) => onChange({ required: e.target.checked })} className="h-4 w-4 rounded border-line" />
          Required
        </label>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => onMove(-1)} disabled={first} className="rounded-lg border border-line p-1.5 text-muted hover:text-ink disabled:opacity-30" aria-label="Move up"><ChevronUp className="h-4 w-4" aria-hidden /></button>
          <button type="button" onClick={() => onMove(1)} disabled={last} className="rounded-lg border border-line p-1.5 text-muted hover:text-ink disabled:opacity-30" aria-label="Move down"><ChevronDown className="h-4 w-4" aria-hidden /></button>
          <button type="button" onClick={onRemove} className="rounded-lg border border-line p-1.5 text-red-600 hover:bg-red-50" aria-label="Remove field"><Trash2 className="h-4 w-4" aria-hidden /></button>
        </div>
      </div>
    </li>
  )
}

function OptionsEditor({ options, onChange }: { options: string[]; onChange: (o: string[]) => void }) {
  const set = (i: number, v: string) => onChange(options.map((o, j) => (j === i ? v : o)))
  const add = () => onChange([...options, ""])
  const remove = (i: number) => onChange(options.filter((_, j) => j !== i))
  return (
    <div className="mt-2 space-y-1.5 rounded-lg border border-line bg-page/40 p-2">
      <p className="text-xs font-medium text-muted">Options</p>
      {options.map((o, i) => (
        <div key={i} className="flex items-center gap-2">
          <input value={o} onChange={(e) => set(i, e.target.value)} placeholder={`Option ${i + 1}`} className={field} />
          <button type="button" onClick={() => remove(i)} className="rounded-lg border border-line p-1.5 text-red-600 hover:bg-red-50" aria-label="Remove option"><Trash2 className="h-4 w-4" aria-hidden /></button>
        </div>
      ))}
      <button type="button" onClick={add} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"><Plus className="h-3.5 w-3.5" aria-hidden /> Add option</button>
    </div>
  )
}
