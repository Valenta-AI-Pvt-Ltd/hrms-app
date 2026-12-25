"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { createElement } from "react"
import { ArrowLeft, AlertTriangle, Award, Building2, CalendarCheck, CalendarX, Check, CheckCircle2, Circle, Clock, IdCard, MinusCircle, PartyPopper, Plus, RotateCcw, Trash2, UserRound, X } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { STEP_LOOK } from "@/components/hr-desk/step-look"
import { fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { Tag } from "@/components/it-assets/parts"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { ITEM_STATUS, ITEM_STATUSES, MAX_ITEMS, MAX_REMARKS, stepOf, type Item, type ItemStatus } from "@/lib/clearance"
import { cn } from "@/lib/utils"
import { changeRelievingDate, removeExit, reopenClearanceStep, saveClearanceStep } from "@/server/actions/clearance"
import type { ClearanceRow, StepLine } from "@/server/clearance"

const small = cn(fieldCls, "mt-0 h-9 px-2")
const textBtn = "text-[13px] font-semibold text-brand underline underline-offset-2 disabled:opacity-60"

type Props = { orgSlug: string; isHr: boolean; today: string; row: ClearanceRow; onClose: () => void }

/** The clearance as its own page, with a way back to the list. */
export function ClearancePageView({ orgSlug, isHr, today, row }: Omit<Props, "onClose">) {
  const router = useRouter()
  const back = `/${orgSlug}/hr-desk/clearance`
  return (
    <div className="space-y-4">
      <Link href={back} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-ink hover:border-brand hover:text-brand">
        <ArrowLeft className="h-4 w-4" aria-hidden />All clearances
      </Link>
      <ClearanceBody orgSlug={orgSlug} isHr={isHr} today={today} row={row} onClose={() => router.push(back)} onBusy={() => {}} busy={false} />
    </div>
  )
}

/** Everything about one exit. Each team fills in its own step here. */
export function ClearanceDetail(props: Props) {
  const [busy, setBusy] = useState(false)
  return (
    <Panel wide title={`Clearance of ${props.row.person.name}`} busy={busy} onClose={props.onClose}>
      <ClearanceBody {...props} busy={busy} onBusy={setBusy} />
    </Panel>
  )
}

function ClearanceBody({ orgSlug, isHr, today, row: r, onClose, busy, onBusy: setBusy }: Props & { busy: boolean; onBusy: (b: boolean) => void }) {
  const mayManage = isHr && !r.own
  return (
      <div className="space-y-5">
        {/* Who, and how far */}
        <section className="overflow-hidden rounded-2xl border border-line">
          <div className="flex flex-wrap items-center gap-4 bg-gradient-to-br from-ink via-[#123446] to-brand px-5 py-4 text-white">
            <Avatar name={r.person.name} image={r.person.image} className="h-14 w-14 text-base ring-2 ring-white/30" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-semibold">{r.person.name}</p>
              <p className="truncate text-sm text-brand-light">{[r.designation, r.department].filter(Boolean).join(" · ") || "No designation"}</p>
            </div>
            <div className="w-full sm:w-56">
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-brand-light">Sign-offs</span>
                <span className="font-semibold tabular-nums">{r.signed.length} of {r.steps.length}</span>
              </div>
              <div className="mt-1.5 flex gap-1" aria-hidden>
                {r.steps.map((st) => (
                  <span key={st.key} className={cn("h-2 flex-1 rounded-full", st.signed ? "bg-emerald-400" : r.next === st.key ? "bg-amber-300" : "bg-white/20")} />
                ))}
              </div>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3">
            <Line icon={IdCard} label="Employee ID">#{r.person.code}</Line>
            <Line icon={Award} label="Designation">{r.designation ?? "—"}</Line>
            <Line icon={Building2} label="Department">{r.department ?? "—"}</Line>
            <Line icon={UserRound} label="Reporting to">{r.manager?.name ?? "—"}</Line>
            <Line icon={CalendarCheck} label="Joining date">{r.joined ?? "—"}</Line>
            <Line icon={CalendarX} label="Relieving date" strong={r.overdue}>{mayManage ? <RelievingDate key={r.relieving} orgSlug={orgSlug} row={r} /> : r.relievingText}</Line>
          </dl>
        </section>
        {r.overdue && (
          <p className="flex items-center gap-2.5 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 ring-1 ring-inset ring-red-200">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" aria-hidden />The relieving date has passed and sign-offs are still missing.
          </p>
        )}
        {r.cleared && (
          <p className="flex items-start gap-2.5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-200">
            <PartyPopper className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
            <span>
            Every team signed off. Cleared on {r.clearedOn}.
            {mayManage && !r.left && (
              <>
                {" "}
                On or after the last day, use &ldquo;Mark as left&rdquo; on <Link href={`/${orgSlug}/people/${r.person.id}`} className="font-semibold underline">the profile</Link> to switch off the sign-in.
              </>
            )}
            </span>
          </p>
        )}
        <ol className="relative space-y-3 before:absolute before:bottom-6 before:left-[2.4rem] before:top-6 before:w-px before:bg-line before:content-[''] sm:before:left-[2.65rem]">
          {r.steps.map((s, n) => (
            <Step key={s.key} orgSlug={orgSlug} number={n + 1} row={r} step={s} today={today} mayReopen={mayManage} onBusy={setBusy} />
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <button type="button" onClick={onClose} disabled={busy} className={plainBtn}>Back to all clearances</button>
          {mayManage && <Remove orgSlug={orgSlug} row={r} onDone={onClose} />}
        </div>
      </div>
  )
}

const Line = ({ icon: Icon, label, strong, children }: { icon: React.ComponentType<{ className?: string }>; label: string; strong?: boolean; children: React.ReactNode }) => (
  <div className="flex min-w-0 items-start gap-2.5 bg-white px-4 py-3">
    <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted" aria-hidden />
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={cn("mt-0.5 break-words text-sm font-medium", strong ? "text-red-700" : "text-ink")}>{children}</dd>
    </div>
  </div>
)

const ITEM_ICON = { DONE: CheckCircle2, PENDING: Clock, NA: MinusCircle } as const
const ITEM_ICON_CLS = { DONE: "text-emerald-600", PENDING: "text-amber-600", NA: "text-gray-400" } as const

function RelievingDate({ orgSlug, row }: { orgSlug: string; row: ClearanceRow }) {
  const { pending, message, run } = useRun()
  const [open, setOpen] = useState(false)
  const [day, setDay] = useState(row.relieving)
  if (!open)
    return (
      <span className="flex flex-wrap gap-x-2">
        {row.relievingText}
        <button type="button" onClick={() => setOpen(true)} className={textBtn}>Change<span className="sr-only"> the relieving date</span></button>
      </span>
    )
  return (
    <form
      className="space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        run(() => changeRelievingDate(orgSlug, row.id, day))
      }}
    >
      <input type="date" required aria-label="Relieving date" value={day} onChange={(e) => setDay(e.target.value)} className={small} />
      <span className="flex gap-3">
        <button type="submit" disabled={pending} className={textBtn}>{pending ? "Saving…" : "Save date"}</button>
        <button type="button" disabled={pending} onClick={() => setOpen(false)} className="text-[13px] text-muted">Cancel</button>
      </span>
      <RunMessage message={message} onlyErrors />
    </form>
  )
}

type StepProps = { orgSlug: string; number: number; row: ClearanceRow; step: StepLine; today: string; mayReopen: boolean; onBusy: (b: boolean) => void }
function Step({ orgSlug, number, row, step: s, today, mayReopen, onBusy }: StepProps) {
  const save = useRun()
  const { title } = stepOf(s.key)
  const next = row.next === s.key
  const look = STEP_LOOK[s.key]
  const done = s.items.filter((i) => i.status !== "PENDING").length
  return (
    <li className={cn("relative rounded-2xl border bg-white p-4 sm:p-5", next ? "border-amber-300 ring-4 ring-amber-50" : "border-line")}>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <span aria-hidden className={cn("relative flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl", look.tile)}>
          {createElement(look.icon, { className: "h-5 w-5" })}
          <span className={cn("absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ring-2 ring-white", s.signed ? "bg-emerald-500 text-white" : "bg-ink text-white")}>
            {s.signed ? <Check className="h-3 w-3" strokeWidth={3} /> : number}
          </span>
        </span>
        <div className="mr-auto min-w-0">
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          <p className="text-[13px] text-muted">{s.signed ? `Signed off by ${s.signed.by} on ${s.signed.on}` : s.signer}</p>
        </div>
        <span className="hidden text-xs font-medium tabular-nums text-muted sm:inline">{done}/{s.items.length} done</span>
        <Tag tone={s.signed ? "green" : next ? "amber" : "grey"}>{s.signed ? "Signed off" : next ? "Waiting for sign-off" : "Not yet"}</Tag>
        {s.signed && mayReopen && (
          <button type="button" disabled={save.pending} onClick={() => run(save, onBusy, () => reopenClearanceStep(orgSlug, row.id, s.key))} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-[13px] font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-60">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />Open again<span className="sr-only">: {title}</span>
          </button>
        )}
      </div>
      {s.may && !s.signed ? (
        // A new version starts the form again with what is saved now. The message is kept below it.
        <StepForm key={s.seen} orgSlug={orgSlug} row={row} step={s} today={today} save={save} onBusy={onBusy} />
      ) : (
        <ul className="mt-4 grid gap-2 text-sm text-ink sm:grid-cols-2">
          {s.items.map((i) => (
            <li key={i.name} className="flex items-start gap-2.5 rounded-xl bg-page/60 px-3 py-2.5">
              {createElement(ITEM_ICON[i.status] ?? Circle, { className: cn("mt-0.5 h-4 w-4 flex-shrink-0", ITEM_ICON_CLS[i.status]) })}
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="font-medium">{i.name}</span>
                  <span className={cn("text-xs", i.status === "PENDING" ? "font-semibold text-amber-700" : "text-muted")}>{i.on ?? ITEM_STATUS[i.status]}</span>
                </span>
                {i.remarks && <span className="mt-0.5 block break-words text-xs text-muted">{i.remarks}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {save.message && <div className="mt-3"><RunMessage message={save.message} /></div>}
    </li>
  )
}

/** The window must not close while something is being saved. */
function run(save: ReturnType<typeof useRun>, onBusy: (b: boolean) => void, action: () => Promise<{ ok: boolean; message?: string }>) {
  save.run(async () => {
    onBusy(true)
    try {
      return await action()
    } finally {
      onBusy(false)
    }
  })
}

function StepForm({ orgSlug, row, step: s, today, save, onBusy }: { orgSlug: string; row: ClearanceRow; step: StepLine; today: string; save: ReturnType<typeof useRun>; onBusy: (b: boolean) => void }) {
  const [items, setItems] = useState<Item[]>(() => s.items.map(({ name, status, date, remarks, extra }) => ({ name, status, date, remarks, extra })))
  const put = (n: number, c: Partial<Item>) => setItems((old) => old.map((i, k) => (k === n ? { ...i, ...c } : i)))
  const first = row.next && row.next !== s.key ? stepOf(row.next).title : null
  const send = (sign: boolean) => run(save, onBusy, () => saveClearanceStep(orgSlug, row.id, s.key, { items, sign, seen: s.seen }))
  const label = (what: string, i: Item) => `${what}, ${i.name || "new item"}`

  return (
    <form
      className="mt-4 rounded-xl bg-page/50 p-3 sm:p-4"
      onSubmit={(e) => {
        e.preventDefault()
        send(false)
      }}
    >
      <div aria-hidden className="hidden gap-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted sm:grid sm:grid-cols-[1.2fr_9rem_9.5rem_1.6fr_2.25rem]">
        <span>Item name</span><span>Status</span><span>Date</span><span>Remarks</span>
      </div>
      <ul className="space-y-3 sm:space-y-2">
        {items.map((i, n) => (
          <li key={n} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[1.2fr_9rem_9.5rem_1.6fr_2.25rem]">
            {i.extra ? (
              <input aria-label="Name of the item" placeholder="Item name" maxLength={80} value={i.name} onChange={(e) => put(n, { name: e.target.value })} className={`${small} col-span-2 sm:col-span-1`} />
            ) : (
              <span className="col-span-2 text-sm font-semibold text-ink sm:col-span-1 sm:font-normal">{i.name}</span>
            )}
            <select
              aria-label={label("Status", i)}
              value={i.status}
              onChange={(e) => {
                const status = e.target.value as ItemStatus
                put(n, { status, date: status === "DONE" ? i.date || today : "" })
              }}
              className={small}
            >
              {ITEM_STATUSES.map((x) => (
                <option key={x} value={x}>{ITEM_STATUS[x]}</option>
              ))}
            </select>
            <input type="date" aria-label={label("Date", i)} max={today} disabled={i.status !== "DONE"} value={i.date} onChange={(e) => put(n, { date: e.target.value })} className={`${small} disabled:bg-page disabled:text-gray-400`} />
            <input aria-label={label("Remarks", i)} placeholder="Remarks" maxLength={MAX_REMARKS} value={i.remarks} onChange={(e) => put(n, { remarks: e.target.value })} className={cn(small, !i.extra && "col-span-2 sm:col-span-1")} />
            {i.extra && (
              <button type="button" aria-label={`Remove ${i.name || "new item"}`} onClick={() => setItems(items.filter((_, k) => k !== n))} className="flex h-9 w-9 items-center justify-center justify-self-end rounded-lg text-muted hover:bg-page hover:text-red-700">
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        {items.length < MAX_ITEMS && (
          <button type="button" onClick={() => setItems([...items, { name: "", status: "PENDING", date: "", remarks: "", extra: true }])} className="mr-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-brand-light px-3.5 text-[13px] font-semibold text-brand hover:bg-brand-tint">
            <Plus className="h-4 w-4" aria-hidden />
            Add item
          </button>
        )}
        {first && <span className="text-[13px] text-muted">{first} is signed off first</span>}
        <button type="submit" disabled={save.pending} className={plainBtn}>{save.pending ? "Saving…" : "Save"}</button>
        {!first && <button type="button" disabled={save.pending} onClick={() => send(true)} className={cn(mainBtn, "gap-1.5")}><Check className="h-4 w-4" aria-hidden />Sign off</button>}
      </div>
    </form>
  )
}

function Remove({ orgSlug, row, onDone }: { orgSlug: string; row: ClearanceRow; onDone: () => void }) {
  const { pending, message, run } = useRun()
  const [sure, setSure] = useState(false)
  if (!sure) return <button type="button" onClick={() => setSure(true)} className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" aria-hidden />Remove clearance</button>
  return (
    <div className="space-y-2">
      <p className="text-sm text-ink">Remove it? All items and sign-offs are lost. {row.person.name} stays in the system.</p>
      <RunMessage message={message} onlyErrors />
      <div className="flex gap-2.5">
        <button type="button" disabled={pending} onClick={() => run(() => removeExit(orgSlug, row.id), onDone)} className="inline-flex h-10 items-center rounded-full bg-red-700 px-5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">
          {pending ? "Removing…" : "Remove"}
        </button>
        <button type="button" disabled={pending} onClick={() => setSure(false)} className={plainBtn}>Keep</button>
      </div>
    </div>
  )
}
