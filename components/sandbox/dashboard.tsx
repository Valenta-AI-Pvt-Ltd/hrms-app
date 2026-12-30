"use client"

import { useState } from "react"
import Link from "next/link"
import { Archive, ArrowRight, FlaskConical, GitCompare, Plus, RotateCcw, ShieldCheck } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { card, Empty, StatusPill } from "@/components/sandbox/parts"
import { useMove } from "@/components/sandbox/use-move"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { SANDBOX_NAME_MAX, SANDBOX_STATUS } from "@/lib/sandbox"
import { archiveSandboxAction, createSandboxAction, enterSandboxAction, resetSandboxAction, setTestingAction, validateSandboxAction } from "@/server/actions/sandbox"
import type { dashboard } from "@/server/sandbox/pages"

type Data = Awaited<ReturnType<typeof dashboard>>
const NOTES = {
  reset: { title: "Reset the sandbox", text: "The sandbox becomes a fresh copy of production. Changes that are not published, and everything done by the test people, are lost. Your real company is not changed.", button: "Reset sandbox" },
  archive: { title: "Archive the sandbox", text: "The sandbox closes for good and changes that are not published are lost. Its history stays, published changes can still be undone, and you can make a new sandbox.", button: "Archive sandbox" },
}

export function SandboxDashboard({ orgSlug, data }: { orgSlug: string; data: Data }) {
  const show = useDisplay()
  const { pending, message, run } = useRun()
  const move = useMove()
  const [open, setOpen] = useState<"create" | "reset" | "archive" | null>(null)
  const [form, setForm] = useState({ name: "", description: "" })
  const box = data.open
  const busy = pending || move.pending
  const when = (iso: string | null) => (iso ? show.dateTime(new Date(iso)) : "Never")

  return (
    <div className="space-y-5">
      <RunMessage message={message} />
      {move.error && <p role="alert" className="text-sm text-red-600">{move.error}</p>}

      {!box ? (
        <Empty title="There is no sandbox yet">
          <p>A sandbox is a copy of your settings with made-up people. Change leave rules, holidays, approvals and more there, try them out, then publish only what you want.</p>
          {data.canOwn
            ? <button type="button" onClick={() => setOpen("create")} className={cn(mainBtn, "mt-4")}><Plus aria-hidden />Create sandbox</button>
            : <p className="mt-3 font-medium text-ink">Ask a Super Admin to create one.</p>}
        </Empty>
      ) : (
        <>
          <section className={card} aria-label="Open sandbox">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800" aria-hidden><FlaskConical className="h-5 w-5" /></span>
                <div className="min-w-0">
                  <h3 className="flex flex-wrap items-center gap-2 text-lg font-semibold text-ink"><span className="break-words">{box.name}</span><StatusPill status={box.status} /></h3>
                  <p className="text-sm text-muted">{SANDBOX_STATUS[box.status].hint}.</p>
                  {box.description && <p className="mt-1 text-sm text-ink">{box.description}</p>}
                </div>
              </div>
              <button type="button" disabled={busy} onClick={() => move.go(() => enterSandboxAction(orgSlug))} className={mainBtn}>{move.pending ? "Opening…" : "Open sandbox"}<ArrowRight aria-hidden /></button>
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4">
              <Figure label="Waiting to be published" value={box.pending} note={`${box.kinds.CREATED} new, ${box.kinds.MODIFIED} changed, ${box.kinds.DELETED} deleted`} />
              <Figure label="Validation errors" value={box.validatedNow ? box.errors : "–"} bad={box.validatedNow && box.errors > 0} note={box.validatedNow ? `${box.warnings} warning${box.warnings === 1 ? "" : "s"}` : box.validatedAt ? "Changed since the last check" : "Not checked yet"} />
              <Figure label="Conflicts" value={box.conflicts} bad={box.conflicts > 0} note="Changed on both sides" />
              <Figure label="New in production" value={box.productionOnly} note="Not in the sandbox yet" />
            </dl>

            <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {[["Version", box.version], ["Created by", box.by], ["Created", when(box.createdAt)], ["Copied from production", when(box.copiedAt)], ["Last changed", when(box.modifiedAt)], ["Last published", when(box.publishedAt)]].map(([k, v]) => (
                <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-medium text-ink">{v}</dd></div>
              ))}
            </dl>

            <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
              <Link href={`/${orgSlug}/settings/sandbox/changes`} className={plainBtn}><GitCompare aria-hidden />{data.canOwn ? "Compare and publish" : "Compare with production"}</Link>
              <button type="button" disabled={busy || !box.pending} onClick={() => run(() => validateSandboxAction(orgSlug))} className={plainBtn}><ShieldCheck aria-hidden />Validate changes</button>
              <button type="button" disabled={busy || (!box.testing && !box.pending)} onClick={() => run(() => setTestingAction(orgSlug, !box.testing))} className={plainBtn}><FlaskConical aria-hidden />{box.testing ? "Stop testing" : "Mark as testing"}</button>
              {data.canOwn && (
                <>
                  <button type="button" disabled={busy} onClick={() => setOpen("reset")} className={plainBtn}><RotateCcw aria-hidden />Reset</button>
                  <button type="button" disabled={busy} onClick={() => setOpen("archive")} className={plainBtn}><Archive aria-hidden />Archive</button>
                </>
              )}
            </div>
            {!data.canOwn && <p className="mt-3 text-xs text-muted">Publishing, undoing, resetting and archiving are for Super Admins.</p>}
          </section>
        </>
      )}

      {data.past.length > 0 && (
        <section className={card}>
          <h3 className="text-[15px] font-semibold text-ink">Archived sandboxes</h3>
          <ul className="mt-2 divide-y divide-line">
            {data.past.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="font-medium text-ink">{p.name}</span>
                <span className="text-muted">By {p.by} · archived {when(p.archivedAt)} · published {p.publishes} time{p.publishes === 1 ? "" : "s"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {open === "create" && (
        <Panel title="Create sandbox" busy={pending} onClose={() => setOpen(null)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => createSandboxAction(orgSlug, form), () => setOpen(null)) }}>
            <Field label="Name"><input required minLength={2} maxLength={SANDBOX_NAME_MAX} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Leave policy 2027" className={fieldCls} /></Field>
            <Field label="What is it for? (optional)"><input maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={fieldCls} /></Field>
            <p className="rounded-lg bg-brand-tint px-3 py-2 text-sm text-brand-dark">Your settings are copied. Your employees, their leave, documents and pay are not: six made-up people are added instead.</p>
            <RunMessage message={message} onlyErrors />
            <FormButtons pending={pending} label="Create sandbox" onClose={() => setOpen(null)} />
          </form>
        </Panel>
      )}
      {box && (open === "reset" || open === "archive") && (
        <Panel title={NOTES[open].title} busy={pending} onClose={() => setOpen(null)}>
          <div className="space-y-4">
            <p className="text-sm text-ink">{NOTES[open].text}</p>
            {box.pending > 0 && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-800">{box.pending} change{box.pending === 1 ? " is" : "s are"} not published and will be lost.</p>}
            <RunMessage message={message} onlyErrors />
            <div className="flex gap-2.5">
              <button type="button" disabled={pending} onClick={() => run(() => (open === "reset" ? resetSandboxAction : archiveSandboxAction)(orgSlug, box.id), () => setOpen(null))} className={cn(mainBtn, "bg-red-600 hover:bg-red-700")}>{pending ? "Working…" : NOTES[open].button}</button>
              <button type="button" disabled={pending} onClick={() => setOpen(null)} className={plainBtn}>Cancel</button>
            </div>
          </div>
        </Panel>
      )}
    </div>
  )
}

function Figure({ label, value, note, bad = false }: { label: string; value: React.ReactNode; note: string; bad?: boolean }) {
  return (
    <div className="flex flex-col bg-white px-4 py-3.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={cn("text-2xl font-semibold", bad ? "text-red-700" : "text-ink")}>{value}</dd>
      <dd className="text-xs text-muted">{note}</dd>
    </div>
  )
}
