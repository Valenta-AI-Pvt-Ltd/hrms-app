"use client"

import { useState } from "react"
import Link from "next/link"
import { Check, Plus, X } from "lucide-react"
import { fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { Tag } from "@/components/it-assets/parts"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { ITEM_STATUS, ITEM_STATUSES, MAX_ITEMS, MAX_REMARKS, stepOf, type Item, type ItemStatus } from "@/lib/clearance"
import { cn } from "@/lib/utils"
import { changeRelievingDate, removeExit, reopenClearanceStep, saveClearanceStep } from "@/server/actions/clearance"
import type { ClearanceRow, StepLine } from "@/server/clearance"

const ITEM_TONE = { PENDING: "amber", DONE: "green", NA: "grey" } as const
const small = cn(fieldCls, "mt-0 h-9 px-2")
const textBtn = "text-[13px] font-semibold text-brand underline underline-offset-2 disabled:opacity-60"

type Props = { orgSlug: string; isHr: boolean; today: string; row: ClearanceRow; onClose: () => void }

/** Everything about one exit. Each team fills in its own step here. */
export function ClearanceDetail({ orgSlug, isHr, today, row: r, onClose }: Props) {
  const [busy, setBusy] = useState(false)
  const mayManage = isHr && !r.own
  return (
    <Panel wide title={`Clearance of ${r.person.name}`} busy={busy} onClose={onClose}>
      <div className="space-y-5">
        <dl className="grid grid-cols-2 gap-4 rounded-xl bg-page/60 p-4 sm:grid-cols-3">
          <Line label="Employee ID">#{r.person.code}</Line>
          <Line label="Designation">{r.designation ?? "—"}</Line>
          <Line label="Department">{r.department ?? "—"}</Line>
          <Line label="Reporting to">{r.manager?.name ?? "—"}</Line>
          <Line label="Joining date">{r.joined ?? "—"}</Line>
          <Line label="Relieving date">{mayManage ? <RelievingDate key={r.relieving} orgSlug={orgSlug} row={r} /> : r.relievingText}</Line>
        </dl>
        {r.overdue && <p className="text-sm font-semibold text-red-700">The relieving date has passed and sign-offs are still missing.</p>}
        {r.cleared && (
          <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            Every team signed off. Cleared on {r.clearedOn}.
            {mayManage && !r.left && (
              <>
                {" "}
                On or after the last day, use &ldquo;Mark as left&rdquo; on <Link href={`/${orgSlug}/people/${r.person.id}`} className="font-semibold underline">the profile</Link> to switch off the sign-in.
              </>
            )}
          </p>
        )}
        <ol className="space-y-3">
          {r.steps.map((s, n) => (
            <Step key={s.key} orgSlug={orgSlug} number={n + 1} row={r} step={s} today={today} mayReopen={mayManage} onBusy={setBusy} />
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={onClose} disabled={busy} className={plainBtn}>Close</button>
          {mayManage && <Remove orgSlug={orgSlug} row={r} onDone={onClose} />}
        </div>
      </div>
    </Panel>
  )
}

const Line = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0">
    <dt className="text-xs text-muted">{label}</dt>
    <dd className="mt-0.5 break-words text-sm text-ink">{children}</dd>
  </div>
)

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
  return (
    <li className={cn("rounded-xl border p-4", next ? "border-brand" : "border-line")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span aria-hidden className={cn("flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-[13px] font-semibold", s.signed ? "bg-emerald-100 text-emerald-800" : "bg-ink text-white")}>
          {s.signed ? <Check className="h-4 w-4" strokeWidth={3} /> : number}
        </span>
        <div className="mr-auto min-w-0">
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          <p className="text-[13px] text-muted">{s.signed ? `Signed off by ${s.signed.by} on ${s.signed.on}` : s.signer}</p>
        </div>
        <Tag tone={s.signed ? "green" : next ? "amber" : "grey"}>{s.signed ? "Signed off" : next ? "Waiting for sign-off" : "Not yet"}</Tag>
        {s.signed && mayReopen && (
          <button type="button" disabled={save.pending} onClick={() => run(save, onBusy, () => reopenClearanceStep(orgSlug, row.id, s.key))} className={textBtn}>
            Open again<span className="sr-only">: {title}</span>
          </button>
        )}
      </div>
      {s.may && !s.signed ? (
        // A new version starts the form again with what is saved now. The message is kept below it.
        <StepForm key={s.seen} orgSlug={orgSlug} row={row} step={s} today={today} save={save} onBusy={onBusy} />
      ) : (
        <ul className="mt-3 divide-y divide-line border-t border-line text-sm text-ink">
          {s.items.map((i) => (
            <li key={i.name} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
              <span className="min-w-28 flex-1">{i.name}</span>
              {i.on && <span className="text-[13px] text-muted">{i.on}</span>}
              <Tag tone={ITEM_TONE[i.status]}>{ITEM_STATUS[i.status]}</Tag>
              {i.remarks && <span className="w-full break-words text-[13px] text-muted">{i.remarks}</span>}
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
      className="mt-3 border-t border-line pt-3"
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
          <button type="button" onClick={() => setItems([...items, { name: "", status: "PENDING", date: "", remarks: "", extra: true }])} className="mr-auto inline-flex h-10 items-center gap-1.5 text-[13px] font-semibold text-brand">
            <Plus className="h-4 w-4" aria-hidden />
            Add item
          </button>
        )}
        {first && <span className="text-[13px] text-muted">{first} is signed off first</span>}
        <button type="submit" disabled={save.pending} className={plainBtn}>{save.pending ? "Saving…" : "Save"}</button>
        {!first && <button type="button" disabled={save.pending} onClick={() => send(true)} className={mainBtn}>Sign off</button>}
      </div>
    </form>
  )
}

function Remove({ orgSlug, row, onDone }: { orgSlug: string; row: ClearanceRow; onDone: () => void }) {
  const { pending, message, run } = useRun()
  const [sure, setSure] = useState(false)
  if (!sure) return <button type="button" onClick={() => setSure(true)} className="h-10 px-2 text-sm font-semibold text-red-700 hover:underline">Remove clearance</button>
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
