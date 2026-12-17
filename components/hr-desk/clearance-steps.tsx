"use client"

import { useState } from "react"
import { X } from "lucide-react"
import { FormButtons, Panel } from "@/components/it-assets/panel"
import { PersonPicker, type Picked } from "@/components/it-assets/person-picker"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { CHOSEN, MAX_SIGNERS, stepOf, STEPS, type ChosenStep } from "@/lib/clearance"
import { saveSigners } from "@/server/actions/clearance"
import type { Signer, Signers } from "@/server/clearance-signers"

/** The five sign-offs and whose they are. HR chooses the people for IT, Admin and Finance here. */
export function ClearanceSteps({ orgSlug, isHr, signers }: { orgSlug: string; isHr: boolean; signers: Signers }) {
  const [choosing, setChoosing] = useState<ChosenStep | null>(null)
  return (
    <section aria-labelledby="how-clearance-works" className="rounded-2xl border border-line bg-white p-4 sm:p-5">
      <h2 id="how-clearance-works" className="text-lg font-semibold text-ink">How clearance works</h2>
      <p className="mt-0.5 text-[13px] text-muted">Every exit goes through these sign-offs, in this order</p>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {STEPS.map((s, n) => {
          const key = CHOSEN.find((c) => c === s.key)
          const people = key ? signers[key] : []
          return (
            <li key={s.key} className="flex flex-col rounded-2xl border border-line p-4">
              <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-ink text-[13px] font-semibold text-white">{n + 1}</span>
              <h3 className="mt-3 text-[15px] font-semibold text-ink">{s.title}</h3>
              <p className="mt-1 text-[13px] text-muted">{s.about}</p>
              <p className="mt-2 text-[13px] font-semibold text-brand">{[s.signer, people.map((p) => p.name).join(", ")].filter(Boolean).join(" · ")}</p>
              {isHr && key && (
                <button type="button" onClick={() => setChoosing(key)} className="mt-auto self-start pt-2 text-[13px] font-semibold text-ink underline underline-offset-2 hover:text-brand">
                  {people.length ? "Change" : "Choose"}
                  <span className="sr-only"> who signs for {s.signer}</span>
                </button>
              )}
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
