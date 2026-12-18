"use client"

import { useEffect, useRef, useState } from "react"
import { Check, ChevronDown, Plus } from "lucide-react"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { addTimeProject } from "@/server/actions/projects"

export const MAX_PROJECTS = 6 // the most projects one block of time can be shared by

const box =
  "h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"

export type NewProject = {
  orgSlug: string
  canAdd: boolean // a manager or HR: the project is added straight away
  approver: string | null // who approves a request; null when nobody needs to
}

/**
 * A dropdown list with a tick box per project, so several can be chosen at once. Projects the person
 * asked for that are not approved yet are marked. At the bottom a new project can be added or asked for.
 */
export function ProjectPicker({ choices, waiting, chosen, max = MAX_PROJECTS, onChange, disabled, ask }: {
  choices: string[]
  waiting: string[]
  chosen: string[]
  max?: number
  onChange: (chosen: string[]) => void
  disabled?: boolean
  ask: NewProject
}) {
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) { setOpen(false); setAsking(false) } }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); setAsking(false) } }
    document.addEventListener("mousedown", out)
    document.addEventListener("keydown", esc)
    return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", esc) }
  }, [open])

  const full = chosen.length >= max
  const isWaiting = (p: string) => waiting.includes(p)
  // Keep the order of the list, so the lines do not jump around
  const toggle = (p: string) => onChange(chosen.includes(p) ? chosen.filter((c) => c !== p) : choices.filter((c) => c === p || chosen.includes(c)))
  return (
    <div ref={ref} className="relative">
      <button type="button" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(box, "flex items-center justify-between gap-2 text-left disabled:bg-page disabled:text-muted")}>
        <span className={cn("truncate", chosen.length === 0 && "text-gray-400")}>{chosen.length === 0 ? "Choose projects" : chosen.join(", ")}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      </button>
      {open && (
        <div className="absolute z-20 mt-1 w-full min-w-[18rem] rounded-lg border border-line bg-white shadow-lg">
          <ul role="listbox" aria-multiselectable="true" aria-label="Projects" className="max-h-64 overflow-auto py-1">
            {choices.map((p) => {
              const on = chosen.includes(p)
              const off = !on && full
              return (
                <li key={p} role="option" aria-selected={on} aria-disabled={off}>
                  <button type="button" disabled={off} onClick={() => toggle(p)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-ink hover:bg-page disabled:cursor-not-allowed disabled:text-gray-400">
                    <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded border", on ? "border-brand bg-brand text-white" : "border-gray-300")}>
                      {on && <Check className="h-3 w-3" aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{p}</span>
                    {isWaiting(p) && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Not approved yet</span>}
                  </button>
                </li>
              )
            })}
            {choices.length === 0 && <li className="px-3 py-2 text-sm text-muted">There are no projects yet.</li>}
            {full && <li className="px-3 py-2 text-xs text-muted">At most {max} projects at a time.</li>}
          </ul>
          <div className="border-t border-line p-2">
            {asking ? (
              <AskForm ask={ask} onDone={(name) => {
                setAsking(false)
                // Ticked straight away; the page brings it into the list a moment later
                if (!chosen.some((c) => c.toLowerCase() === name.toLowerCase()) && !full) onChange([...chosen, name])
              }} onCancel={() => setAsking(false)} />
            ) : (
              <button type="button" onClick={() => setAsking(true)} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm font-semibold text-brand hover:bg-page">
                <Plus className="h-4 w-4" aria-hidden /> {ask.canAdd ? "Add a new project" : "Project not in the list? Ask for it"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** A new project right from the dropdown: added straight away by a manager, asked for by anybody else. */
function AskForm({ ask, onDone, onCancel }: { ask: NewProject; onDone: (name: string) => void; onCancel: () => void }) {
  const [v, setV] = useState({ name: "", client: "", note: "" })
  const { pending, message, run } = useRun()
  const send = () => {
    const name = v.name.trim()
    run(() => addTimeProject(ask.orgSlug, v), () => onDone(name))
  }
  return (
    // Not a <form>: it can sit inside the timesheet's own form
    <div role="group" aria-label={ask.canAdd ? "Add a new project" : "Ask for a new project"} className="space-y-2 p-1" onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); send() } }}>
      <input autoFocus aria-label="New project name" placeholder="Project name" maxLength={80} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={box} />
      <input aria-label="Client (optional)" placeholder="Client (optional)" maxLength={80} value={v.client} onChange={(e) => setV({ ...v, client: e.target.value })} className={box} />
      {!ask.canAdd && <input aria-label="Why do you need it? (optional)" placeholder="Why do you need it? (optional)" maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} className={box} />}
      <p className="text-xs text-muted">
        {ask.canAdd
          ? "Everybody can log time on it straight away."
          : ask.approver
            ? <>Sent to <strong className="text-ink">{ask.approver}</strong> to approve. You can log time on it now; it is marked as not approved until then.</>
            : "Nobody needs to approve it."}
      </p>
      <RunMessage message={message} onlyErrors />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={pending} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60">Cancel</button>
        <button type="button" onClick={send} disabled={pending || v.name.trim().length < 2} className="h-9 rounded-lg bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
          {pending ? "Sending…" : ask.canAdd ? "Add project" : "Send for approval"}
        </button>
      </div>
    </div>
  )
}
