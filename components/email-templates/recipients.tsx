"use client"

import { useEffect, useId, useState } from "react"
import { Lock, Mail, Plus, UserRound, UsersRound, X } from "lucide-react"
import { fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { eventOf, GROUPS, isAddress, MAX_PEOPLE } from "@/lib/email-templates"
import { cn } from "@/lib/utils"
import { saveRecipientsAction } from "@/server/actions/email-templates"
import type { Person, RecipientsView } from "@/server/email-templates"

const chip = "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-[13px]"

/** Whether the email is sent, and who gets it besides the person it is for. */
export function Recipients({ orgSlug, eventKey, saved, people }: { orgSlug: string; eventKey: string; saved: RecipientsView; people: Person[] }) {
  const event = eventOf(eventKey)!
  const { pending, message, run } = useRun()
  const [enabled, setEnabled] = useState(saved.enabled)
  const [to, setTo] = useState(saved.to)
  const [cc, setCc] = useState(saved.cc)
  const [adding, setAdding] = useState<"To" | "CC" | null>(null)
  const dirty = enabled !== saved.enabled || String(to) !== String(saved.to) || String(cc) !== String(saved.cc)

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  return (
    <form
      aria-label="Recipients" className="space-y-4 rounded-2xl border border-line bg-white p-5"
      onSubmit={(e) => { e.preventDefault(); run(() => saveRecipientsAction(orgSlug, eventKey, { enabled, to, cc, seen: saved.seen })) }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-ink">Recipients</h3>
        {event.always ? <p className="text-sm text-muted">Always on</p> : (
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4 accent-brand" /> Send this email</label>
        )}
      </div>
      <PeopleRow what="To" fixed={event.to} list={to} people={people} onRemove={(p) => setTo(to.filter((x) => x !== p))} onAdd={event.private ? undefined : () => setAdding("To")} />
      {event.private ? (
        <p className="flex items-start gap-2 rounded-xl bg-page px-3.5 py-3 text-[13px] text-muted"><Lock className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden /> {event.private}</p>
      ) : (
        <>
          <PeopleRow what="CC" list={cc} people={people} onRemove={(p) => setCc(cc.filter((x) => x !== p))} onAdd={() => setAdding("CC")} />
          <p className="text-xs text-muted">Everyone here gets the whole email, every time it is sent, and can see the other addresses.</p>
        </>
      )}
      <RunMessage message={message} />
      {!(event.always && event.private) && <button type="submit" disabled={pending || !dirty} className={mainBtn}>{pending ? "Saving…" : "Save recipients"}</button>}
      {adding && <AddPeople what={adding} people={people} manager={!!event.manager} used={[...to, ...cc]} left={MAX_PEOPLE - (adding === "To" ? to : cc).length} onAdd={(p) => (adding === "To" ? setTo([...to, p]) : setCc([...cc, p]))} onClose={() => setAdding(null)} />}
    </form>
  )
}

const labelOf = (people: Person[], p: string) => (p === "manager" || p === "hr" ? GROUPS[p] : p.startsWith("email:") ? p.slice(6) : people.find((u) => `user:${u.id}` === p)?.name ?? "Someone who left")

function PeopleRow({ what, fixed, list, people, onRemove, onAdd }: { what: "To" | "CC"; fixed?: string; list: string[]; people: Person[]; onRemove: (p: string) => void; onAdd?: () => void }) {
  return (
    <div className="flex items-start gap-3">
      <span className="w-7 flex-shrink-0 pt-1.5 text-[13px] font-semibold text-ink">{what}</span>
      <div className="flex min-w-0 flex-1 flex-wrap gap-2">
        {fixed && <span className={cn(chip, "border-line bg-page text-ink")} title="Always gets it">{fixed}</span>}
        {list.map((p) => (
          <span key={p} className={cn(chip, "border-brand-light bg-brand-tint pr-1 text-ink")}>
            <span className="truncate">{labelOf(people, p)}</span>
            <button type="button" onClick={() => onRemove(p)} aria-label={`Remove ${labelOf(people, p)} from ${what}`} className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full hover:bg-white"><X className="h-3.5 w-3.5" aria-hidden /></button>
          </span>
        ))}
        {onAdd && <button type="button" onClick={onAdd} className={cn(chip, "border-dashed border-brand font-semibold text-brand hover:bg-brand-tint")}><Plus className="h-3.5 w-3.5" aria-hidden /> Add {what === "To" ? "people" : "CC"}</button>}
      </div>
    </div>
  )
}

/** Search and add several people, a group, or any other address. Stays open until closed. */
function AddPeople({ what, people, manager, used, left, onAdd, onClose }: { what: "To" | "CC"; people: Person[]; manager: boolean; used: string[]; left: number; onAdd: (p: string) => void; onClose: () => void }) {
  const id = useId()
  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()
  const typed = isAddress(q) && !people.some((u) => u.email.toLowerCase() === q) ? [{ value: `email:${q}`, name: q, note: "Not a user of your company", icon: Mail }] : []
  const groups = (Object.keys(GROUPS) as (keyof typeof GROUPS)[]).filter((g) => g !== "manager" || manager).filter((g) => GROUPS[g].toLowerCase().includes(q))
    .map((g) => ({ value: g as string, name: GROUPS[g] as string, note: g === "hr" ? "Super Admins, HR Admins and HR Managers" : "The manager of the person the email is about", icon: UsersRound }))
  const found = people.filter((u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)).map((u) => ({ value: `user:${u.id}`, name: u.name, note: u.email, icon: UserRound }))
  const options = [...typed, ...groups, ...found].filter((o) => !used.includes(o.value))

  return (
    <Panel title={what === "To" ? "Add people to To" : "Add people to CC"} onClose={onClose}>
      <div className="space-y-4">
        <label htmlFor={id} className="block text-[13px] font-semibold text-ink">
          Search, or type an email address
          <input id={id} autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="Name or email" className={fieldCls} />
        </label>
        {left <= 0 && <p role="status" className="text-sm text-muted">{MAX_PEOPLE} people are added. Remove someone to add another.</p>}
        <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
          {options.slice(0, 50).map((o) => (
            <li key={o.value} className="flex items-center gap-3 px-3.5 py-2.5">
              <o.icon className="h-4 w-4 flex-shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{o.name}</span><span className="block truncate text-xs text-muted">{o.note}</span></span>
              <button type="button" disabled={left <= 0} onClick={() => { onAdd(o.value); setQuery("") }} aria-label={`Add ${o.name}`} className={cn(plainBtn, "h-8 px-3")}><Plus aria-hidden /> Add</button>
            </li>
          ))}
          {!options.length && <li className="px-3.5 py-6 text-center text-sm text-muted">Nobody matches. Type a full email address to add someone else.</li>}
        </ul>
        {options.length > 50 && <p className="text-xs text-muted">Showing 50 of {options.length}. Search to find more.</p>}
        <button type="button" onClick={onClose} className={mainBtn}>Done</button>
      </div>
    </Panel>
  )
}
