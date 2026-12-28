"use client"

import { useState } from "react"
import { Plus } from "lucide-react"
import { Field, fieldCls, FormButtons, mainBtn, Panel, Saved } from "@/components/it-assets/panel"
import { PersonPicker, type Picked } from "@/components/it-assets/person-picker"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { CLEARANCE_PANEL, clearanceFiltersInUse, PROGRESS, STEPS, type ClearanceFilters, type Progress, type StepKey } from "@/lib/clearance"
import type { Showing } from "@/lib/it-assets"
import { startExit } from "@/server/actions/clearance"
import { DeskBar } from "./desk-bar"
import { Chips, Choice, Days, filterHeading, FilterForm, PeopleFields, same, wrongDates, type PeopleLists } from "./filter-fields"
import { RequiredMark } from "@/components/ui/required-mark"

type Lists = PeopleLists & { designations: string[]; reportingTo: Picked }
type Props = { orgSlug: string; filters: ClearanceFilters; options: Showing[]; lists: Lists; mayExport: boolean; isHr: boolean }

export function ClearanceControls({ orgSlug, filters, options, lists, mayExport, isHr }: Props) {
  return (
    <DeskBar
      orgSlug={orgSlug}
      showing={filters.showing}
      options={options}
      q={filters.q}
      search="Search name or ID"
      filtersInUse={clearanceFiltersInUse(filters)}
      exportPath={mayExport ? "/api/export/clearance" : null}
      panel={(apply, close) => <ClearanceFilter filters={filters} lists={lists} onApply={apply} onClose={close} />}
    >
      {isHr && <StartClearance orgSlug={orgSlug} />}
    </DeskBar>
  )
}

function ClearanceFilter({ filters, lists, onClose, onApply }: { filters: ClearanceFilters; lists: Lists; onClose: () => void; onApply: (f: Record<string, string>) => void }) {
  const [f, setF] = useState(filters)
  const [manager, setManager] = useState<Picked>(lists.manager)
  const [reportingTo, setReportingTo] = useState<Picked>(lists.reportingTo)
  const put = (c: Partial<ClearanceFilters>) => setF((old) => ({ ...old, ...c }))

  function apply() {
    if (wrongDates(f.relievingFrom, f.relievingTo)) return
    const all = { ...f, manager: manager?.id ?? "", reportingTo: reportingTo?.id ?? "" }
    onApply(
      Object.fromEntries(
        CLEARANCE_PANEL.map((k) => {
          const v = all[k]
          return [k, typeof v === "string" ? v.trim() : v.join(",")]
        })
      )
    )
  }

  return (
    <FilterForm title="Filter clearance" onClose={onClose} onApply={apply} onClear={() => onApply(Object.fromEntries(CLEARANCE_PANEL.map((k) => [k, ""])))}>
      <PeopleFields f={f} put={put} lists={lists} manager={manager} onManager={setManager} />
      <h3 className={filterHeading}>Columns</h3>
      <Choice label="Designation" every="All designations" options={same(lists.designations)} value={f.designation} onChange={(designation) => put({ designation })} />
      <Days label="Relieving date" from={f.relievingFrom} to={f.relievingTo} onFrom={(relievingFrom) => put({ relievingFrom })} onTo={(relievingTo) => put({ relievingTo })} />
      <PersonPicker label="Reporting to" placeholder="Choose a manager" value={reportingTo} onChange={setReportingTo} />
      <Chips label="Clearance progress" options={Object.entries(PROGRESS)} value={f.progress} onChange={(v) => put({ progress: v as Progress[] })} />
      <Chips label="Pending with" options={STEPS.map((s) => [s.key, s.team] as const)} value={f.pending} onChange={(v) => put({ pending: v as StepKey[] })} />
    </FilterForm>
  )
}

function StartClearance({ orgSlug }: { orgSlug: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${mainBtn} flex-1 gap-1.5 whitespace-nowrap sm:flex-none`}><Plus className="h-4 w-4" aria-hidden /> Start clearance</button>
      {open && <StartForm orgSlug={orgSlug} onClose={() => setOpen(false)} />}
    </>
  )
}

function StartForm({ orgSlug, onClose }: { orgSlug: string; onClose: () => void }) {
  const { pending, message, run } = useRun()
  const [person, setPerson] = useState<Picked>(null)
  const [day, setDay] = useState("")
  return (
    <Panel title="Start clearance" busy={pending} onClose={onClose}>
      {message?.ok ? (
        <Saved text={message.text} onClose={onClose} />
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            run(async () => (person ? startExit(orgSlug, person.id, day) : { ok: false, message: "Choose the employee from the list" }))
          }}
        >
          <PersonPicker label="Employee leaving" placeholder="Type a name" value={person} onChange={setPerson} required />
          <Field label={<>Relieving date<RequiredMark /></>}>
            <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} className={fieldCls} />
          </Field>
          <p className="text-[13px] text-muted">The employee and the reporting manager get a notice. After each sign-off the next team is told.</p>
          <RunMessage message={message} />
          <FormButtons pending={pending} label="Start clearance" onClose={onClose} />
        </form>
      )}
    </Panel>
  )
}
