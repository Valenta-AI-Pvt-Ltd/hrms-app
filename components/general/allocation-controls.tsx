"use client"

import { useState } from "react"
import { Plus } from "lucide-react"
import { mainBtn } from "@/components/it-assets/panel"
import type { Picked } from "@/components/it-assets/person-picker"
import { DeskBar } from "@/components/hr-desk/desk-bar"
import { Chips, Choice, Days, filterHeading, FilterForm, PeopleFields, same, wrongDates, type PeopleLists } from "@/components/hr-desk/filter-fields"
import { ALLOCATION_PANEL, ALLOCATION_STATUS, allocationFiltersInUse, SERVICE_REGIONS, type AllocationFilters } from "@/lib/general"
import type { Showing } from "@/lib/it-assets"
import { cn } from "@/lib/utils"
import type { AllocationPerson } from "@/server/allocations"
import { AllocationForm } from "./allocation-form"
import { ImportButton } from "./import-button"

type Lists = PeopleLists & { lines: string[]; regions: string[]; places: string[] }
type Props = { orgSlug: string; filters: AllocationFilters; options: Showing[]; lists: Lists; mayExport: boolean; canAdd: boolean; canImport: boolean; choices: AllocationPerson[] }

const TEMPLATE = "Employee ID,Status,Service Region,Service Line,Start Date,End Date,Location\n2004,Allocated - Full Time,AU,Digital Transformation,01-Jan-2027,,Bangalore\n"

export function AllocationControls({ orgSlug, filters, options, lists, mayExport, canAdd, canImport, choices }: Props) {
  const [adding, setAdding] = useState(false)
  return (
    <DeskBar
      orgSlug={orgSlug}
      showing={filters.showing}
      options={options}
      q={filters.q}
      search="Search employee or service line"
      filtersInUse={allocationFiltersInUse(filters)}
      exportPath={mayExport ? "/api/export/allocations" : null}
      panel={(apply, close) => <AllocationFilter filters={filters} lists={lists} onApply={apply} onClose={close} />}
    >
      {canImport && (
        <ImportButton
          orgSlug={orgSlug}
          list="allocations"
          title="Import allocation logs"
          template={TEMPLATE}
          about={<>Columns: <b>Employee ID</b> (or email), <b>Status</b> (Full time, Part time or Bench), <b>Service Region</b> (such as {SERVICE_REGIONS.join(", ")}; a new one is added), <b>Service Line</b>, <b>Start Date</b>, End Date and Location. Each person&apos;s rows are put in order of start date; a new one ends the one before, as in the form.</>}
        />
      )}
      {canAdd && (
        <>
          <button type="button" onClick={() => setAdding(true)} className={`${mainBtn} inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap sm:flex-none`}><Plus className="h-4 w-4" aria-hidden /> Add allocation</button>
          {adding && <AllocationForm orgSlug={orgSlug} choices={choices} lines={lists.lines} regions={lists.regions} places={lists.places} editing={null} onClose={() => setAdding(false)} />}
        </>
      )}
    </DeskBar>
  )
}

function AllocationFilter({ filters, lists, onClose, onApply }: { filters: AllocationFilters; lists: Lists; onClose: () => void; onApply: (f: Record<string, string>) => void }) {
  const [f, setF] = useState(filters)
  const [manager, setManager] = useState<Picked>(lists.manager)
  const put = (c: Partial<AllocationFilters>) => setF((old) => ({ ...old, ...c }))

  function apply() {
    if (wrongDates(f.startFrom, f.startTo) || wrongDates(f.endFrom, f.endTo)) return
    const all = { ...f, manager: manager?.id ?? "" }
    onApply(Object.fromEntries(ALLOCATION_PANEL.map((k) => {
      const v = all[k]
      return [k, Array.isArray(v) ? v.join(",") : k === "current" && v === "all" ? "" : String(v).trim()]
    })))
  }

  return (
    <FilterForm title="Filter allocation logs" onClose={onClose} onApply={apply} onClear={() => onApply(Object.fromEntries(ALLOCATION_PANEL.map((k) => [k, ""])))}>
      <p className="-mt-3 text-[13px] text-muted">Every column in this list can be filtered</p>
      <PeopleFields f={f} put={put} lists={lists} manager={manager} onManager={setManager} />
      <h3 className={filterHeading}>Columns</h3>
      <Chips label="Status" options={Object.entries(ALLOCATION_STATUS)} value={f.status} onChange={(v) => put({ status: v as AllocationFilters["status"] })} />
      <Days label="Start date" from={f.startFrom} to={f.startTo} onFrom={(startFrom) => put({ startFrom })} onTo={(startTo) => put({ startTo })} />
      <Days label="End date" from={f.endFrom} to={f.endTo} onFrom={(endFrom) => put({ endFrom })} onTo={(endTo) => put({ endTo })} />
      <div role="group" aria-label="Allocation">
        <p className="text-[13px] font-semibold text-ink">Allocation</p>
        <div className="mt-1.5 inline-flex overflow-hidden rounded-lg border border-gray-300">
          {([["all", "All"], ["current", "Current only"], ["ended", "Ended"]] as const).map(([k, text]) => (
            <button key={k} type="button" aria-pressed={f.current === k} onClick={() => put({ current: k })} className={cn("px-3 py-2 text-[13px] font-semibold", f.current === k ? "bg-ink text-white" : "bg-white text-ink hover:bg-page")}>{text}</button>
          ))}
        </div>
      </div>
      <Chips label="Service region" options={same(lists.regions)} value={f.region} onChange={(v) => put({ region: v as AllocationFilters["region"] })} />
      <Choice label="Service line" every="All service lines" options={same(lists.lines)} value={f.line} onChange={(line) => put({ line })} />
      <Choice label="Location of the allocation" every="All locations" options={same(lists.places)} value={f.place} onChange={(place) => put({ place })} />
    </FilterForm>
  )
}
