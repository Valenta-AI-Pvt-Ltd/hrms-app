"use client"

import { useState } from "react"
import { AlertTriangle, CheckCircle2, ChevronDown, Download, ShieldCheck, UploadCloud, XCircle } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { Field, fieldCls, mainBtn, Panel, plainBtn, Saved } from "@/components/it-assets/panel"
import { card, Diff, Empty, KindPill } from "@/components/sandbox/parts"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { SANDBOX_NOTE_MAX, type Check, type ShownChange } from "@/lib/sandbox"
import { publishAction, resolveConflictAction, reviewPublishAction, updateFromProductionAction, validateSandboxAction } from "@/server/actions/sandbox"
import type { comparisonPage } from "@/server/sandbox/compare"

type Data = Awaited<ReturnType<typeof comparisonPage>>
const LOOK = {
  error: { Icon: XCircle, cls: "text-red-700", label: "Error" },
  warning: { Icon: AlertTriangle, cls: "text-amber-700", label: "Warning" },
  pass: { Icon: CheckCircle2, cls: "text-emerald-700", label: "Passed" },
}
const RANK = { error: 0, warning: 1, pass: 2 }

export function Checks({ checks }: { checks: Check[] }) {
  return (
    <ul className="divide-y divide-line">
      {[...checks].sort((a, b) => RANK[a.level] - RANK[b.level]).map((c, i) => {
        const { Icon, cls, label } = LOOK[c.level]
        return (
          <li key={i} className="flex items-start gap-2.5 py-2.5 text-sm">
            <Icon className={cn("mt-0.5 h-4 w-4 flex-shrink-0", cls)} aria-hidden />
            <span className="min-w-0"><span className="sr-only">{label}: </span><span className="font-semibold text-ink">{c.title}.</span> <span className="text-ink">{c.message}</span>{c.fix && <span className="block text-muted">How to fix: {c.fix}</span>}</span>
          </li>
        )
      })}
    </ul>
  )
}

export function SandboxChanges({ orgSlug, data, canPublish }: { orgSlug: string; data: Data; canPublish: boolean }) {
  const show = useDisplay()
  const { pending, message, run } = useRun()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [review, setReview] = useState(false)
  const byKey = new Map(data.changes.map((c) => [c.key, c]))
  const ready = data.changes.filter((c) => !c.conflict)
  // Changes that are gone or in conflict by now no longer count
  const chosen = data.changes.filter((c) => picked.has(c.key) && !c.conflict)
  const modules = [...new Set(data.changes.map((c) => c.module))]

  /** Choosing a change also chooses what it needs; leaving one out also leaves out what needs it. */
  const toggle = (keys: string[], on: boolean) => setPicked((old) => {
    const next = new Set(old)
    const walk = (k: string) => {
      if (on === next.has(k)) return
      if (on) { next.add(k); byKey.get(k)?.needs.forEach(walk) }
      else { next.delete(k); data.changes.filter((c) => c.needs.includes(k)).forEach((c) => walk(c.key)) }
    }
    keys.forEach(walk)
    return next
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending || !data.changes.length} onClick={() => run(() => validateSandboxAction(orgSlug))} className={plainBtn}><ShieldCheck aria-hidden />{pending ? "Working…" : "Validate changes"}</button>
        {data.productionOnly.length > 0 && <button type="button" disabled={pending} onClick={() => run(() => updateFromProductionAction(orgSlug))} className={plainBtn}><Download aria-hidden />Bring in {data.productionOnly.length} from production</button>}
        {canPublish && <button type="button" disabled={pending || !chosen.length} onClick={() => setReview(true)} className={mainBtn}><UploadCloud aria-hidden />Review and publish{chosen.length ? ` (${chosen.length})` : ""}</button>}
        {!canPublish && data.changes.length > 0 && <p className="text-xs text-muted">A Super Admin publishes the changes.</p>}
      </div>
      <RunMessage message={message} />

      {data.checks && data.changes.length > 0 && (
        <section className={card}>
          <h3 className="text-[15px] font-semibold text-ink">Validation</h3>
          {data.validatedAt && <p className="text-xs text-muted">Checked {show.dateTime(new Date(data.validatedAt))}. Changes with errors cannot be published; warnings are for you to decide.</p>}
          <Checks checks={data.checks} />
        </section>
      )}

      {!data.changes.length ? (
        <Empty title="The sandbox and production are the same">Open the sandbox and change something in its settings. It shows here, next to the value in production.</Empty>
      ) : (
        <>
          {canPublish && (
            <label className="flex items-center gap-2.5 px-1 text-sm font-medium text-ink">
              <input type="checkbox" className="h-4 w-4" checked={ready.length > 0 && chosen.length === ready.length} disabled={!ready.length} onChange={(e) => toggle(ready.map((c) => c.key), e.target.checked)} />
              Choose all {ready.length} that can be published
            </label>
          )}
          {modules.map((m) => (
            <section key={m} aria-label={m} className="space-y-2.5">
              <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">{m}</h3>
              {data.changes.filter((c) => c.module === m).map((c) => (
                <ChangeCard key={c.key} orgSlug={orgSlug} c={c} needs={c.needs.map((k) => byKey.get(k)?.name ?? "")} picked={picked.has(c.key)} canPick={canPublish} busy={pending} onPick={(on) => toggle([c.key], on)} onResolve={(keep) => run(() => resolveConflictAction(orgSlug, c.key, c.rev, keep))} />
              ))}
            </section>
          ))}
        </>
      )}

      {data.productionOnly.length > 0 && (
        <Fold title={`Changed only in production (${data.productionOnly.length})`} note="Made in production after the sandbox was copied. They are not affected by publishing.">
          {data.productionOnly.map((c) => <Row key={c.key} name={c.name} note={`${c.typeLabel} · ${c.module}`}><KindPill kind={c.kind} /></Row>)}
        </Fold>
      )}
      {data.unchanged.length > 0 && (
        <Fold title={`Unchanged (${data.unchanged.length})`} note="The same on both sides.">
          {data.unchanged.map((c) => <Row key={c.key} name={c.name} note={`${c.typeLabel} · ${c.module}`} />)}
        </Fold>
      )}

      {review && <PublishPanel orgSlug={orgSlug} chosen={chosen} onClose={() => setReview(false)} />}
    </div>
  )
}

function ChangeCard({ c, needs, picked, canPick, busy, onPick, onResolve }: { orgSlug: string; c: ShownChange; needs: string[]; picked: boolean; canPick: boolean; busy: boolean; onPick: (on: boolean) => void; onResolve: (keep: "production" | "sandbox") => void }) {
  const show = useDisplay()
  return (
    <article className={cn("rounded-2xl border bg-white p-4", c.conflict ? "border-amber-400" : picked ? "border-brand" : "border-line")}>
      <div className="mb-3 flex items-start gap-3">
        {canPick && <input type="checkbox" checked={picked && !c.conflict} disabled={!!c.conflict} onChange={(e) => onPick(e.target.checked)} aria-label={`Publish ${c.name}`} className="mt-1 h-4 w-4 flex-shrink-0" />}
        <div className="min-w-0 flex-1">
          <h4 className="break-words font-semibold text-ink">{c.name}</h4>
          <p className="text-xs text-muted">{c.typeLabel}{c.by && c.at ? ` · changed by ${c.by}, ${show.dateTime(new Date(c.at))}` : ""}</p>
        </div>
        <KindPill kind={c.kind} />
      </div>
      <Diff fields={c.fields} kind={c.kind} />
      {needs.length > 0 && <p className="mt-2 text-xs text-muted">Goes together with: {needs.join(", ")}</p>}
      {c.conflict && (
        <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">{c.conflict}. Which version do you want to keep?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => onResolve("production")} className={plainBtn}>Keep production</button>
            <button type="button" disabled={busy} onClick={() => onResolve("sandbox")} className={plainBtn}>Keep the sandbox change</button>
          </div>
          <p className="mt-2 text-xs">This only updates the sandbox. Nothing changes in production until you publish.</p>
        </div>
      )}
    </article>
  )
}

function PublishPanel({ orgSlug, chosen, onClose }: { orgSlug: string; chosen: ShownChange[]; onClose: () => void }) {
  const { pending, message, run } = useRun()
  // What was on the screen when the panel opened is what gets published, even if the page behind refreshes
  const [list] = useState(chosen)
  const [checks, setChecks] = useState<Check[] | null>(null)
  const [apply, setApply] = useState(false)
  const [note, setNote] = useState("")
  const [sure, setSure] = useState(false)
  const [done, setDone] = useState(false)
  const send = list.map((c) => ({ key: c.key, rev: c.rev }))
  const errors = checks?.filter((c) => c.level === "error").length ?? 0
  const check = () => run(async () => {
    const r = await reviewPublishAction(orgSlug, send, apply)
    setChecks(r.data ?? null)
    return r
  })

  if (done) return <Panel title="Published" onClose={onClose}><Saved text={`${message?.text ?? "Done"}. You can see it, or undo it, in History.`} onClose={onClose} /></Panel>
  return (
    <Panel title="Publish to production" wide busy={pending} onClose={onClose}>
      <div className="space-y-5">
        <section>
          <h3 className="text-sm font-semibold text-ink">{list.length} change{list.length === 1 ? "" : "s"} for your real company</h3>
          <ul className="mt-2 max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {list.map((c) => (
              <li key={c.key} className="px-3.5 py-2.5 text-sm">
                <p className="flex items-center justify-between gap-3"><span className="min-w-0 break-words font-medium text-ink">{c.name}</span><KindPill kind={c.kind} /></p>
                {c.kind === "MODIFIED" && c.fields.map((f) => <p key={f.label} className="break-words text-muted">{f.label}: <span className="line-through">{f.production}</span> → <span className="font-medium text-ink">{f.sandbox}</span></p>)}
              </li>
            ))}
          </ul>
        </section>

        {list.some((c) => c.changesAllowance) && (
          <label className="flex items-start gap-2.5 text-sm text-ink">
            <input type="checkbox" checked={apply} disabled={pending} onChange={(e) => { setApply(e.target.checked); setChecks(null); setSure(false) }} className="mt-0.5 h-4 w-4" />
            <span>Also give the new number of days to people who already have a balance this year.<span className="block text-xs text-muted">Otherwise it applies to balances made from now on. Leave types given in parts always follow the new rule.</span></span>
          </label>
        )}
        <Field label="Note for the history (optional)"><input value={note} maxLength={SANDBOX_NOTE_MAX} onChange={(e) => setNote(e.target.value)} className={fieldCls} /></Field>

        {checks ? (
          <section>
            <h3 className="text-sm font-semibold text-ink">{errors ? `${errors} problem${errors === 1 ? "" : "s"} to solve first` : "Ready to publish"}</h3>
            <Checks checks={checks.filter((c) => c.level !== "pass")} />
            {!errors && (
              <label className="mt-2 flex items-start gap-2.5 text-sm font-medium text-ink">
                <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5 h-4 w-4" />
                I have reviewed these changes. They apply to everyone in the real company straight away.
              </label>
            )}
          </section>
        ) : <p className="text-sm text-muted">Check the chosen changes against production as it is now. You publish after that.</p>}

        <RunMessage message={message} onlyErrors />
        <div className="flex flex-wrap gap-2.5 border-t border-line pt-4">
          {checks && !errors
            ? <button type="button" disabled={pending || !sure} onClick={() => run(() => publishAction(orgSlug, { chosen: send, note, applyAllowances: apply }), () => setDone(true))} className={mainBtn}><UploadCloud aria-hidden />{pending ? "Publishing…" : "Publish now"}</button>
            : <button type="button" disabled={pending} onClick={check} className={mainBtn}><ShieldCheck aria-hidden />{pending ? "Checking…" : checks ? "Check again" : "Check these changes"}</button>}
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
      </div>
    </Panel>
  )
}

function Fold({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-2xl border border-line bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">{title}<ChevronDown className="h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden /></summary>
      <div className="border-t border-line px-5 py-3"><p className="text-sm text-muted">{note}</p><ul className="mt-1 max-h-96 divide-y divide-line overflow-y-auto">{children}</ul></div>
    </details>
  )
}
const Row = ({ name, note, children }: { name: string; note: string; children?: React.ReactNode }) => (
  <li className="flex items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0"><span className="block break-words font-medium text-ink">{name}</span><span className="block text-xs text-muted">{note}</span></span>{children}</li>
)
