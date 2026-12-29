"use client"

import { useState } from "react"
import { ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from "lucide-react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { asIcon, CATEGORY_ICONS } from "@/lib/helpdesk-cases"
import { cn } from "@/lib/utils"
import {
  moveCategoryAction, moveFaqAction, removeCategoryAction, removeFaqAction, saveCategoryAction, saveFaqAction,
} from "@/server/actions/helpdesk-cases"
import type { CategoryCard, FaqItem } from "@/server/helpdesk-cases"
import { catIcon } from "./cat-icons"
import { RequiredMark } from "@/components/ui/required-mark"

const toggleCls = (on: boolean) => cn("inline-flex h-7 items-center rounded-full px-2.5 text-xs font-semibold", on ? "bg-emerald-50 text-emerald-700" : "bg-page text-muted")
const iconBtn = "flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-page disabled:opacity-40"

export function ManageCases({ orgSlug, categories, faqs }: { orgSlug: string; categories: CategoryCard[]; faqs: FaqItem[] }) {
  const { pending, message, run } = useRun()
  const [editFaq, setEditFaq] = useState<FaqItem | null | "new">(null)

  return (
    <div className="space-y-6">
      <RunMessage message={message} />

      <CategoryList orgSlug={orgSlug} categories={categories} />

      {/* FAQs */}
      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">FAQ answers</h2>
            <p className="text-[13px] text-muted">Shown on the FAQ tab when published</p>
          </div>
          <button type="button" onClick={() => setEditFaq("new")} className={cn(mainBtn, "h-9 px-4 text-[13px]")}><Plus className="h-4 w-4" aria-hidden /> Add FAQ</button>
        </div>
        {faqs.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted">No FAQs yet. Add common questions and answers here.</p>
        ) : (
          <ul className="divide-y divide-line">
            {faqs.map((f, i) => (
              <li key={f.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{f.question}</span>
                  <span className="block truncate text-xs text-muted">{f.category ? `${f.category} · ` : ""}{f.answer}</span>
                </span>
                <button type="button" disabled={pending} onClick={() => run(() => saveFaqAction(orgSlug, { question: f.question, answer: f.answer, categoryId: f.categoryId, published: !f.published }, f.id))} className={toggleCls(f.published)}>{f.published ? "Published" : "Draft"}</button>
                <span className="hidden items-center sm:flex">
                  <button type="button" disabled={pending || i === 0} onClick={() => run(() => moveFaqAction(orgSlug, f.id, "up"))} aria-label="Move up" className={iconBtn}><ChevronUp className="h-4 w-4" aria-hidden /></button>
                  <button type="button" disabled={pending || i === faqs.length - 1} onClick={() => run(() => moveFaqAction(orgSlug, f.id, "down"))} aria-label="Move down" className={iconBtn}><ChevronDown className="h-4 w-4" aria-hidden /></button>
                </span>
                <button type="button" onClick={() => setEditFaq(f)} aria-label="Edit FAQ" className={iconBtn}><Pencil className="h-4 w-4" aria-hidden /></button>
                <button type="button" disabled={pending} onClick={() => window.confirm("Remove this FAQ?") && run(() => removeFaqAction(orgSlug, f.id))} aria-label="Remove FAQ" className={cn(iconBtn, "hover:bg-red-50 hover:text-red-700")}><Trash2 className="h-4 w-4" aria-hidden /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {editFaq !== null && <FaqForm orgSlug={orgSlug} categories={categories} editing={editFaq === "new" ? null : editFaq} onClose={() => setEditFaq(null)} />}
    </div>
  )
}

/** The Ask Us categories with everything HR can do to them. Also shown on Settings > General. */
export function CategoryList({ orgSlug, categories }: { orgSlug: string; categories: CategoryCard[] }) {
  const { pending, message, run } = useRun()
  const [editCat, setEditCat] = useState<CategoryCard | null | "new">(null)
  return (
    <div className="space-y-3">
      <RunMessage message={message} />
      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Ask Us categories</h2>
            <p className="text-[13px] text-muted">The cards people raise a request from</p>
          </div>
          <button type="button" onClick={() => setEditCat("new")} className={cn(mainBtn, "h-9 px-4 text-[13px]")}><Plus className="h-4 w-4" aria-hidden /> Add category</button>
        </div>
        {categories.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted">No categories yet. Add one so Ask Us is not empty.</p>
        ) : (
          <ul className="divide-y divide-line">
            {categories.map((c, i) => {
              const Icon = catIcon(c.icon)
              return (
                <li key={c.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden><Icon className="h-[18px] w-[18px]" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{c.name}</span>
                    <span className="block truncate text-xs text-muted">{c.description || "No description"} · {c.tickets} request{c.tickets === 1 ? "" : "s"}</span>
                  </span>
                  <button type="button" disabled={pending} onClick={() => run(() => saveCategoryAction(orgSlug, { name: c.name, description: c.description, icon: asIcon(c.icon), active: !c.active }, c.id))} className={toggleCls(c.active)}>{c.active ? "Active" : "Hidden"}</button>
                  <span className="hidden items-center sm:flex">
                    <button type="button" disabled={pending || i === 0} onClick={() => run(() => moveCategoryAction(orgSlug, c.id, "up"))} aria-label="Move up" className={iconBtn}><ChevronUp className="h-4 w-4" aria-hidden /></button>
                    <button type="button" disabled={pending || i === categories.length - 1} onClick={() => run(() => moveCategoryAction(orgSlug, c.id, "down"))} aria-label="Move down" className={iconBtn}><ChevronDown className="h-4 w-4" aria-hidden /></button>
                  </span>
                  <button type="button" onClick={() => setEditCat(c)} aria-label={`Edit ${c.name}`} className={iconBtn}><Pencil className="h-4 w-4" aria-hidden /></button>
                  <button type="button" disabled={pending} onClick={() => window.confirm(`Remove "${c.name}"? Past requests keep their history.`) && run(() => removeCategoryAction(orgSlug, c.id))} aria-label={`Remove ${c.name}`} className={cn(iconBtn, "hover:bg-red-50 hover:text-red-700")}><Trash2 className="h-4 w-4" aria-hidden /></button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      {editCat !== null && <CategoryForm orgSlug={orgSlug} editing={editCat === "new" ? null : editCat} onClose={() => setEditCat(null)} />}
    </div>
  )
}

function CategoryForm({ orgSlug, editing, onClose }: { orgSlug: string; editing: CategoryCard | null; onClose: () => void }) {
  const { pending, message, run } = useRun()
  const [name, setName] = useState(editing?.name ?? "")
  const [description, setDescription] = useState(editing?.description ?? "")
  const [icon, setIcon] = useState<string>(editing?.icon ?? "HelpCircle")
  const [active, setActive] = useState(editing?.active ?? true)

  return (
    <Panel title={editing ? "Edit category" : "Add category"} onClose={onClose} busy={pending}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => saveCategoryAction(orgSlug, { name, description, icon: asIcon(icon), active }, editing?.id), onClose) }}>
        <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        <Field label={<>Name<RequiredMark /></>}>
          <input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Attendance Rectification" className={fieldCls} />
        </Field>
        <Field label="Description">
          <input maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="One line shown under the card" className={fieldCls} />
        </Field>
        <Field label="Icon">
          <div className="mt-1.5 flex flex-wrap gap-2">
            {CATEGORY_ICONS.map((k) => {
              const Icon = catIcon(k)
              return (
                <button key={k} type="button" aria-pressed={icon === k} aria-label={k} onClick={() => setIcon(k)} className={cn("flex h-10 w-10 items-center justify-center rounded-lg border", icon === k ? "border-brand bg-brand-tint text-brand" : "border-gray-300 text-muted hover:border-brand/50")}>
                  <Icon className="h-5 w-5" aria-hidden />
                </button>
              )
            })}
          </div>
        </Field>
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 rounded border-gray-300" />
          <span className="text-[13px] text-ink">Show this card on Ask Us</span>
        </label>
        <RunMessage message={message} />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={pending} className={plainBtn}>Cancel</button>
          <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Panel>
  )
}

function FaqForm({ orgSlug, categories, editing, onClose }: { orgSlug: string; categories: CategoryCard[]; editing: FaqItem | null; onClose: () => void }) {
  const { pending, message, run } = useRun()
  const [question, setQuestion] = useState(editing?.question ?? "")
  const [answer, setAnswer] = useState(editing?.answer ?? "")
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? "")
  const [published, setPublished] = useState(editing?.published ?? true)

  return (
    <Panel side wide title={editing ? "Edit FAQ" : "Add FAQ"} onClose={onClose} busy={pending}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => saveFaqAction(orgSlug, { question, answer, categoryId: categoryId || null, published }, editing?.id), onClose) }}>
        <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        <Field label={<>Question<RequiredMark /></>}>
          <input required minLength={5} maxLength={200} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. How do I check my attendance?" className={fieldCls} />
        </Field>
        <Field label={<>Answer<RequiredMark /></>}>
          <textarea required minLength={5} maxLength={4000} rows={6} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Write the answer people will read" className={cn(fieldCls, "h-auto py-2")} />
        </Field>
        <Field label="Category (optional)">
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={fieldCls}>
            <option value="">No category</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} className="h-4 w-4 rounded border-gray-300" />
          <span className="text-[13px] text-ink">Publish on the FAQ tab</span>
        </label>
        <RunMessage message={message} />
        <div className="-mx-5 -mb-5 flex justify-end gap-2 border-t border-line bg-white px-5 py-4">
          <button type="button" onClick={onClose} disabled={pending} className={plainBtn}>Cancel</button>
          <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Panel>
  )
}
