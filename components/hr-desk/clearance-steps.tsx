"use client"

import { useState } from "react"
import { Route, UserPen, UserRound, X } from "lucide-react"
import { FormButtons, Panel } from "@/components/it-assets/panel"
import { PersonPicker, type Picked } from "@/components/it-assets/person-picker"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { CHOSEN, MAX_SIGNERS, stepOf, STEPS, type ChosenStep } from "@/lib/clearance"
import { cn } from "@/lib/utils"
import { saveSigners } from "@/server/actions/clearance"
import type { Signer, Signers } from "@/server/clearance-signers"
import { STEP_LOOK } from "./step-look"

/** The five sign-offs and whose they are. HR chooses the people for IT, Admin and Finance here. */
export function ClearanceSteps({ orgSlug, isHr, signers }: { orgSlug: string; isHr: boolean; signers: Signers }) {
  const [choosing, setChoosing] = useState<ChosenStep | null>(null)
  return (
    <section aria-labelledby="how-clearance-works" className="rounded-2xl border border-line bg-white p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Route className="h-5 w-5" /></span>
        <div>
          <h2 id="how-clearance-works" className="text-[15px] font-semibold text-ink">How clearance works</h2>
          <p className="text-[13px] text-muted">Every exit goes through these sign-offs, in this order</p>
        </div>
      </div>
      <ol className="relative mt-6 grid grid-cols-1 gap-5 lg:grid-cols-5 lg:gap-3">
        {/* The line that joins the steps */}
        <span className="absolute bottom-6 left-6 top-6 w-0.5 bg-line lg:inset-x-[10%] lg:bottom-auto lg:top-6 lg:h-0.5 lg:w-auto" aria-hidden />
        {STEPS.map((s, n) => {
          const key = CHOSEN.find((c) => c === s.key)
          const people = key ? signers[key] : []
          const { icon: Icon, tile, ring } = STEP_LOOK[s.key]
          return (
            <li key={s.key} className="relative flex gap-4 lg:flex-col lg:items-center lg:h-full">
              <span className={cn("relative z-10 flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl ring-4 ring-white", tile)} aria-hidden>
                <Icon className="h-5 w-5" />
                <span className={cn("absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px] font-bold text-ink ring-1", ring)}>{n + 1}</span>
              </span>
              <div className="flex min-w-0 flex-1 flex-col rounded-2xl border border-line bg-white p-4 lg:mt-4 lg:w-full">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Step {n + 1}</p>
                <h3 className="mt-1 text-[15px] font-semibold leading-snug text-ink">{s.title}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-muted lg:min-h-[3.75rem]">{s.about}</p>
                <div className="mt-auto border-t border-line pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Signed off by</p>
                  {isHr && key && (
                    <button type="button" onClick={() => setChoosing(key)} className="-my-1 -mr-2 inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-brand hover:bg-brand-tint">
                      <UserPen className="h-3.5 w-3.5" aria-hidden />{people.length ? "Change" : "Choose"}
                      <span className="sr-only"> who signs for {s.signer}</span>
                    </button>
                  )}
                    </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-ink ring-1 ring-line"><UserRound className="h-3.5 w-3.5 text-muted" aria-hidden />{s.signer}</span>
                    {people.map((p) => <span key={p.id} className="inline-flex items-center whitespace-nowrap rounded-full bg-brand-tint px-2.5 py-1 text-xs font-medium text-brand-dark">{p.name}</span>)}
                  </div>
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      {choosing && <ChooseSigners orgSlug={orgSlug} step={choosing} now={signers[choosing]} onClose={() => setChoosing(null)} />}
    </section>
  )
}

function ChooseSigners({ orgSlug, step, now, onClose }: { orgSlug: string; step: ChosenStep; now: Signer[]; onClose: () => void }) {
  const { pending, message, run } = useRun()
  const [people, setPeople] = useState(now)
  const { signer, title } = stepOf(step)
  const add = (p: Picked) => p && setPeople((old) => (old.some((o) => o.id === p.id) ? old : [...old, p]))
  return (
    <Panel title={`Who signs for ${signer}`} busy={pending} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          run(() => saveSigners(orgSlug, step, people.map((p) => p.id)), onClose)
        }}
      >
        <p className="text-[13px] text-muted">
          One of them signs off &ldquo;{title}&rdquo; for everybody who leaves, so they see all exits. Nobody chosen: HR signs.
        </p>
        {people.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {people.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-1 pl-3 pr-1 text-sm text-ink">
                {p.name}
                <button type="button" aria-label={`Remove ${p.name}`} onClick={() => setPeople(people.filter((o) => o.id !== p.id))} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-red-700">
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        {/* A new field for each person, so it is empty again */}
        {people.length < MAX_SIGNERS && <PersonPicker key={people.length} label="Add a person" placeholder="Type a name" value={null} onChange={add} />}
        <RunMessage message={message} onlyErrors />
        <FormButtons pending={pending} label="Save" onClose={onClose} />
      </form>
    </Panel>
  )
}
