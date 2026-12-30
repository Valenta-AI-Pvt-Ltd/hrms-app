"use client"

import { useState } from "react"
import { Check, Minus, Undo2 } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { mainBtn, Panel, plainBtn, Saved } from "@/components/it-assets/panel"
import { card, Diff, Empty, KindPill } from "@/components/sandbox/parts"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { previewUndoAction, undoPublishAction } from "@/server/actions/sandbox"
import type { deploymentHistory } from "@/server/sandbox/pages"

type Data = Awaited<ReturnType<typeof deploymentHistory>>
type Preview = { rev: string; steps: { position: number; name: string; typeLabel: string; can: boolean; note: string | null; people: string[] }[] }

export function Deployments({ orgSlug, data }: { orgSlug: string; data: Data }) {
  const show = useDisplay()
  const { pending, message, run } = useRun()
  const [undo, setUndo] = useState<{ id: string; preview: Preview; done: boolean } | null>(null)
  if (!data.rows.length) return <Empty title="Nothing has been published yet">Every publish, and every undo, is listed here with exactly what changed.</Empty>
  const can = undo?.preview.steps.filter((s) => s.can).length ?? 0

  return (
    <div className="space-y-3">
      {!undo && <RunMessage message={message} onlyErrors />}
      {data.rows.map((d) => (
        <article key={d.id} className={card}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                {d.kind === "PUBLISH" ? "Publish" : "Undo of a publish"}: {d.count} change{d.count === 1 ? "" : "s"}
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", d.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{d.ok ? "Done" : "Failed, nothing changed"}</span>
                {d.undone && <span className="rounded-full bg-gray-200 px-2.5 py-0.5 text-xs font-semibold text-gray-700">Undone later</span>}
              </h3>
              <p className="text-sm text-muted">{d.by} · {show.dateTime(new Date(d.at))} · {d.sandbox}</p>
              {d.note && <p className="mt-1 text-sm text-ink">{d.note}</p>}
              {d.message && <p className="mt-1 text-sm text-red-700">{d.message}</p>}
            </div>
            {data.canOwn && d.ok && d.kind === "PUBLISH" && !d.undone && (
              <button type="button" disabled={pending} className={plainBtn}
                onClick={() => run(async () => { const r = await previewUndoAction(orgSlug, d.id); if (r.data) setUndo({ id: d.id, preview: r.data, done: false }); return r })}><Undo2 aria-hidden />Undo</button>
            )}
          </div>
          {d.changes.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium text-brand">Show what changed</summary>
              <ul className="mt-3 space-y-3">
                {d.changes.map((c) => (
                  <li key={c.id}>
                    <p className="mb-1.5 flex flex-wrap items-center gap-2 text-sm"><span className="font-medium text-ink">{c.name}</span><span className="text-muted">{c.typeLabel}</span>{c.skipped ? <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">Left as it was</span> : <KindPill kind={c.kind} />}</p>
                    {c.note && <p className="mb-1.5 text-xs text-muted">{c.note}</p>}
                    {!c.skipped && <Diff fields={c.fields} kind={c.kind} left="Before" right="After" />}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </article>
      ))}

      {undo?.done && <Panel title="Undone" onClose={() => setUndo(null)}><Saved text={`${message?.text ?? "Done"}.`} onClose={() => setUndo(null)} /></Panel>}
      {undo && !undo.done && (
        <Panel title="Undo this publish" wide busy={pending} onClose={() => setUndo(null)}>
          <div className="space-y-4">
            <p className="text-sm text-ink">{can ? "Production gets its earlier values back. This is recorded as a new entry in the history. Leave people asked for in the meantime is not counted again." : "None of these changes can be undone any more."}</p>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {undo.preview.steps.map((s) => (
                <li key={s.position} className="flex items-start gap-2.5 px-3.5 py-2.5 text-sm">
                  {s.can ? <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-700" aria-hidden /> : <Minus className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-700" aria-hidden />}
                  <span className="min-w-0"><span className="font-medium text-ink">{s.name}</span> <span className="text-muted">{s.typeLabel} · {s.can ? "will be undone" : "stays as it is"}</span>{s.note && <span className="block text-xs text-muted">{s.note}.{s.people.length > 0 && <> People: {s.people.slice(0, 10).join(", ")}{s.people.length > 10 && ` and ${s.people.length - 10} more`}.</>}</span>}</span>
                </li>
              ))}
            </ul>
            <RunMessage message={message} onlyErrors />
            <div className="flex gap-2.5">
              <button type="button" disabled={pending || !can} onClick={() => run(() => undoPublishAction(orgSlug, undo.id, undo.preview.rev), () => setUndo({ ...undo, done: true }))} className={cn(mainBtn, "bg-red-600 hover:bg-red-700")}>{pending ? "Undoing…" : `Undo ${can} change${can === 1 ? "" : "s"}`}</button>
              <button type="button" disabled={pending} onClick={() => setUndo(null)} className={plainBtn}>Cancel</button>
            </div>
          </div>
        </Panel>
      )}
    </div>
  )
}
