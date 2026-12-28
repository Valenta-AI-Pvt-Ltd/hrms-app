"use client"

import { useState } from "react"
import { Banknote, CalendarHeart, FileCheck2, HelpCircle, Lightbulb, Lock, MessageCircleQuestion, Paperclip, Plus, Send, Shapes, UserRound, Users } from "lucide-react"
import { useRouter } from "next/navigation"
import { useDisplay } from "@/components/display-provider"
import { fieldCls, mainBtn, Panel, plainBtn, Saved } from "@/components/it-assets/panel"
import { PersonPicker, type Picked } from "@/components/it-assets/person-picker"
import { Avatar } from "@/components/ui/avatar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { DOCUMENT_ACCEPT } from "@/lib/document-types"
import { CATEGORIES, FILE_TOO_LARGE, MAX_FILE_BYTES, MAX_SOLUTION, MAX_TEXT, NOT_SET, PRIORITIES, wallTime } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import type { MyLine } from "@/server/hr-desk"
import { RequiredMark } from "@/components/ui/required-mark"

type Props = { orgSlug: string; me: MyLine; isHr: boolean }
const CATEGORY_ICON: Record<string, React.ComponentType<{ className?: string }>> = { "General query": MessageCircleQuestion, Leave: CalendarHeart, Payroll: Banknote, Others: Shapes }
const PRIORITY_DOT: Record<string, string> = { High: "bg-red-500", Medium: "bg-amber-500", Low: "bg-gray-400" }
const star = <RequiredMark />

/** Everybody raises their own requests. HR can also raise one for somebody else. */
export function RaiseRequest(props: Props) {
  const [open, setOpen] = useState(false)
  if (!props.me && !props.isHr) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${mainBtn} flex-1 gap-1.5 whitespace-nowrap sm:flex-none`}><Plus className="h-4 w-4" aria-hidden /> Raise a request</button>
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

  const label = "mb-1.5 block text-[13px] font-semibold text-ink"
  const field = cn(fieldCls, "rounded-xl focus:border-brand")

  return (
    <Panel title="HR support request" busy={pending} onClose={onClose}>
      {done ? (
        <Saved text={done} onClose={onClose} />
      ) : (
        <form className="space-y-5" onSubmit={submit}>
          <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
          {isHr ? (
            <PersonPicker label="Employee" placeholder="Type a name" value={person} onChange={setPerson} required />
          ) : (
            <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand p-3.5 text-white">
              <Avatar name={me?.name ?? "?"} className="h-11 w-11 text-sm ring-2 ring-white/20" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{me?.name}</p>
                <p className="truncate text-xs text-white/70">#{me?.code}{me && <span className="sm:hidden"> · Reports to {me.manager ?? "nobody"}</span>}</p>
              </div>
              {me && <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs ring-1 ring-inset ring-white/15 sm:inline-flex"><UserRound className="h-3.5 w-3.5" aria-hidden />Reports to {me.manager ?? "nobody"}</span>}
            </div>
          )}
          {isHr && me && person?.id === me.id && <p className="-mt-3 text-[13px] text-muted">Reporting to: {me.manager ?? "nobody"}</p>}

          <fieldset>
            <legend className={label}>HR category{star}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CATEGORIES.map((c) => {
                const Icon = CATEGORY_ICON[c] ?? HelpCircle
                const on = v.category === c
                return (
                  <label key={c} className={cn("flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-3 text-center text-xs font-semibold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/30", on ? "border-brand bg-brand-tint/60 text-brand-dark" : "border-line text-ink hover:border-brand-light")}>
                    <input type="radio" name="category" required value={c} checked={on} onChange={set("category")} className="sr-only" />
                    <span className={cn("flex h-9 w-9 items-center justify-center rounded-lg", on ? "bg-brand text-white" : "bg-page text-muted")} aria-hidden><Icon className="h-4.5 w-4.5" /></span>
                    {c}
                  </label>
                )
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className={label}>Priority level</legend>
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-page p-1">
              {(["", ...PRIORITIES] as const).map((p) => {
                const on = v.priority === p
                return (
                  <label key={p || "none"} className={cn("flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/30", on ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink")}>
                    <input type="radio" name="priority" value={p} checked={on} onChange={set("priority")} className="sr-only" />
                    {p && <span className={cn("h-2 w-2 rounded-full", PRIORITY_DOT[p])} aria-hidden />}
                    {p || NOT_SET}
                  </label>
                )
              })}
            </div>
          </fieldset>

          <div>
            <div className="flex items-baseline justify-between">
              <label htmlFor="hr-description" className={label}>Description{star}</label>
              <span className="text-xs tabular-nums text-muted">{v.description.length}/{MAX_TEXT}</span>
            </div>
            <textarea id="hr-description" required minLength={5} maxLength={MAX_TEXT} rows={4} value={v.description} onChange={set("description")} placeholder="What do you need help with? Add the details HR will need." className={cn(field, "mt-0 h-auto py-2.5")} />
          </div>

          <div>
            <label htmlFor="hr-solution" className={label}>Proposed solution <span className="font-normal text-muted">(if any)</span></label>
            <span className="relative block">
              <Lightbulb className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-500" aria-hidden />
              <input id="hr-solution" maxLength={MAX_SOLUTION} value={v.proposedSolution} onChange={set("proposedSolution")} placeholder="How you think it could be solved" className={cn(field, "mt-0 pl-9")} />
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="hr-when" className={label}>Date and time{star}</label>
              <input id="hr-when" type="datetime-local" required value={v.raisedAt} onChange={set("raisedAt")} className={cn(field, "mt-0")} />
            </div>
            <div>
              <span className={label}>Attachment</span>
              <label className={cn("flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-dashed px-3 text-sm transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/30", file ? "border-brand-light bg-brand-tint/40 text-brand-dark" : "border-gray-300 text-muted hover:border-brand-light hover:text-ink")}>
                <input key={sent} type="file" accept={DOCUMENT_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="sr-only" />
                {file ? <FileCheck2 className="h-4 w-4 flex-shrink-0" aria-hidden /> : <Paperclip className="h-4 w-4 flex-shrink-0" aria-hidden />}
                <span className="truncate font-medium">{file ? file.name : "Add a file"}</span>
              </label>
              <p className="mt-1 text-[11px] text-muted">PDF, JPG, PNG or Word, up to 5 MB</p>
            </div>
          </div>

          <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/30", isPrivate ? "border-amber-200 bg-amber-50/60" : "border-line bg-page/50")}>
            <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg", isPrivate ? "bg-amber-100 text-amber-800" : "bg-white text-muted ring-1 ring-line")} aria-hidden>
              {isPrivate ? <Lock className="h-4 w-4" /> : <Users className="h-4 w-4" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">Private to HR</span>
              <span className="block text-[13px] text-muted">{isPrivate ? "Only HR and the employee can see this request." : "HR, the employee and their managers can see this request."}</span>
            </span>
            <input type="checkbox" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} className="peer sr-only" />
            <span className={cn("relative h-6 w-11 flex-shrink-0 rounded-full transition", isPrivate ? "bg-amber-500" : "bg-gray-300")} aria-hidden>
              <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", isPrivate ? "left-5.5" : "left-0.5")} />
            </span>
          </label>

          <RunMessage message={message} />
          <div className="flex flex-wrap items-center gap-2.5 border-t border-line pt-4">
            <button type="button" disabled={pending} onClick={onClose} className={cn(plainBtn, "flex-1 sm:flex-none")}>Cancel</button>
            <button type="submit" value="another" disabled={pending} className={cn(plainBtn, "flex-1 sm:ml-auto sm:flex-none")}><Plus className="h-4 w-4" aria-hidden /> Submit and new</button>
            <button type="submit" disabled={pending} className={cn(mainBtn, "w-full gap-2 sm:w-auto")}><Send className="h-4 w-4" aria-hidden />{pending ? "Sending…" : "Submit"}</button>
          </div>
        </form>
      )}
    </Panel>
  )
}
