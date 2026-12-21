"use client"

import { useState } from "react"
import { Check } from "lucide-react"
import { Panel, fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { convertAction } from "@/server/actions/joiners"
import { cn } from "@/lib/utils"

const STEPS = [
  "Their profile goes live and they get an Employee ID.",
  "A temporary sign-in is emailed to their personal email.",
  "IT is asked to set up their official email and laptop.",
  "The onboarding checklist starts for them.",
  "Their reporting manager is notified.",
]

/** Convert a candidate to an employee: now, or scheduled for a day before joining. */
export function ConvertModal({ orgSlug, id, name, email, joining, onClose, onDone }: { orgSlug: string; id: string; name: string; email: string | null; joining: string; onClose: () => void; onDone: () => void }) {
  const { pending, message, run } = useRun()
  const [when, setWhen] = useState<"now" | "schedule">("now")
  const [date, setDate] = useState("")

  const go = () => run(() => convertAction(orgSlug, id, when === "schedule" ? date : null), onDone)

  return (
    <Panel title="Convert to employee" wide busy={pending} onClose={onClose}>
      <div className="space-y-5">
        <p className="text-sm text-muted">Turning <span className="font-semibold text-ink">{name}</span> into an employee.</p>

        <div className="rounded-2xl bg-page p-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">This will happen automatically</h3>
          <ul className="space-y-2">
            {STEPS.map((s) => (
              <li key={s} className="flex items-start gap-2 text-sm text-ink"><Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" aria-hidden /> {s}</li>
            ))}
          </ul>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-[13px] font-semibold text-ink">When</legend>
          <Radio on={when === "schedule"} onClick={() => setWhen("schedule")} title="Schedule for later" note="Recommended: a day before joining, so their first sign-in is ready on day one." />
          {when === "schedule" && <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cn(fieldCls, "max-w-xs")} aria-label="Convert on" />}
          <Radio on={when === "now"} onClick={() => setWhen("now")} title="Convert now" note={`Their account is created straight away. ${email ? "" : "No official email yet — IT adds it later."}`} />
        </fieldset>

        <p className="rounded-lg bg-brand-tint px-3 py-2 text-xs text-brand-dark">A welcome email with a temporary password goes to their personal email. Joining date on file: {joining}.</p>

        <RunMessage message={message} onlyErrors />

        <div className="flex gap-2.5 border-t border-line pt-4">
          <button type="button" disabled={pending || (when === "schedule" && !date)} onClick={go} className={mainBtn}>{pending ? "Working…" : when === "schedule" ? "Schedule conversion" : "Convert now"}</button>
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
      </div>
    </Panel>
  )
}

function Radio({ on, onClick, title, note }: { on: boolean; onClick: () => void; title: string; note: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={cn("flex w-full items-start gap-3 rounded-xl border p-3 text-left", on ? "border-brand bg-brand-tint/40" : "border-line bg-white hover:bg-page")}>
      <span className={cn("mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border-2", on ? "border-brand" : "border-gray-300")}>{on && <span className="h-2 w-2 rounded-full bg-brand" />}</span>
      <span><span className="block text-sm font-semibold text-ink">{title}</span><span className="block text-xs text-muted">{note}</span></span>
    </button>
  )
}
