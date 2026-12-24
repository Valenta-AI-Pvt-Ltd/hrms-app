"use client"

import { useState } from "react"
import { Plus } from "lucide-react"
import { mainBtn, Panel, Saved, FormButtons } from "@/components/it-assets/panel"
import { PersonPicker, type Picked } from "@/components/it-assets/person-picker"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import type { Showing } from "@/lib/it-assets"
import { ITEMS, ONBOARDING_PANEL, onboardingFiltersInUse, type ItemKey, type OnboardingFilters } from "@/lib/onboarding"
import { addNewJoiner } from "@/server/actions/onboarding"
import { DeskBar } from "./desk-bar"
import { Days, filterHeading, FilterForm, PeopleFields, Three, Words, wrongDates, type PeopleLists } from "./filter-fields"

type Props = { orgSlug: string; filters: OnboardingFilters; options: Showing[]; lists: PeopleLists; mayExport: boolean; isHr: boolean }

export function OnboardingControls({ orgSlug, filters, options, lists, mayExport, isHr }: Props) {
  return (
    <DeskBar
      orgSlug={orgSlug}
      showing={filters.showing}
      options={options}
      q={filters.q}
      search="Search new joiner"
      filtersInUse={onboardingFiltersInUse(filters)}
      exportPath={mayExport ? "/api/export/onboarding" : null}
      panel={(apply, close) => <OnboardingFilter filters={filters} lists={lists} onApply={apply} onClose={close} />}
    >
      {isHr && <AddJoiner orgSlug={orgSlug} />}
    </DeskBar>
  )
}

function OnboardingFilter({ filters, lists, onClose, onApply }: { filters: OnboardingFilters; lists: PeopleLists; onClose: () => void; onApply: (f: Record<string, string>) => void }) {
  const [f, setF] = useState(filters)
  const [manager, setManager] = useState<Picked>(lists.manager)
  const put = (c: Partial<OnboardingFilters>) => setF((old) => ({ ...old, ...c }))
  const without = (list: ItemKey[], key: ItemKey) => list.filter((k) => k !== key)

  function apply() {
    if (wrongDates(f.addedFrom, f.addedTo) || wrongDates(f.changedFrom, f.changedTo)) return
    const all = { ...f, manager: manager?.id ?? "" }
    onApply(
      Object.fromEntries(
        ONBOARDING_PANEL.map((k) => {
          const v = all[k]
          return [k, typeof v === "string" ? v.trim() : v.join(",")]
        })
      )
    )
  }

  return (
    <FilterForm title="Filter onboarding" onClose={onClose} onApply={apply} onClear={() => onApply(Object.fromEntries(ONBOARDING_PANEL.map((k) => [k, ""])))}>
      <PeopleFields f={f} put={put} lists={lists} manager={manager} onManager={setManager} />
      <h3 className={filterHeading}>Columns</h3>
      <Days label="Added time" from={f.addedFrom} to={f.addedTo} onFrom={(addedFrom) => put({ addedFrom })} onTo={(addedTo) => put({ addedTo })} />
      <Words label="Modified by" placeholder="Name or employee ID" value={f.by} onChange={(by) => put({ by })} />
      <Days label="Modified time" from={f.changedFrom} to={f.changedTo} onFrom={(changedFrom) => put({ changedFrom })} onTo={(changedTo) => put({ changedTo })} />
      <div>
        <p className="text-[13px] font-semibold text-ink">Checklist items</p>
        <div className="mt-1.5 divide-y divide-line rounded-xl border border-line px-3">
          {ITEMS.map(({ key, label }) => (
            <Three
              key={key}
              row
              label={label}
              yes="Yes"
              no="No"
              value={f.yes.includes(key) ? "yes" : f.no.includes(key) ? "no" : "any"}
              onChange={(v) => put({ yes: v === "yes" ? [...without(f.yes, key), key] : without(f.yes, key), no: v === "no" ? [...without(f.no, key), key] : without(f.no, key) })}
            />
          ))}
        </div>
      </div>
    </FilterForm>
  )
}

function AddJoiner({ orgSlug }: { orgSlug: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${mainBtn} flex-1 gap-1.5 whitespace-nowrap sm:flex-none`}><Plus className="h-4 w-4" aria-hidden /> Add new joiner</button>
      {open && <JoinerForm orgSlug={orgSlug} onClose={() => setOpen(false)} />}
    </>
  )
}

function JoinerForm({ orgSlug, onClose }: { orgSlug: string; onClose: () => void }) {
  const { pending, message, run } = useRun()
  const [person, setPerson] = useState<Picked>(null)
  return (
    <Panel title="Add new joiner" busy={pending} onClose={onClose}>
      {message?.ok ? (
        <Saved text={message.text} onClose={onClose} />
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            run(async () => (person ? addNewJoiner(orgSlug, person.id) : { ok: false, message: "Choose the employee from the list" }))
          }}
        >
          <PersonPicker label="Employee" placeholder="Type a name" value={person} onChange={setPerson} />
          <p className="text-[13px] text-muted">The person must already be under Employees. They get a checklist of {ITEMS.length} items and a notice, and so does their manager.</p>
          <RunMessage message={message} />
          <FormButtons pending={pending} label="Add new joiner" onClose={onClose} />
        </form>
      )}
    </Panel>
  )
}
