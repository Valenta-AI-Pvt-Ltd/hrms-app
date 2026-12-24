"use client"

import { useState } from "react"
import { Plus } from "lucide-react"
import { mainBtn } from "@/components/it-assets/panel"
import type { Picked } from "@/components/it-assets/person-picker"
import { DeskBar } from "@/components/hr-desk/desk-bar"
import { Chips, Days, filterHeading, FilterForm, PeopleFields, Words, wrongDates, type PeopleLists } from "@/components/hr-desk/filter-fields"
import { CLEARANCE_STATE, EXIT_PANEL, exitFiltersInUse, REASONS, REJOIN, type ExitFilters, type Rejoin } from "@/lib/general"
import type { Showing } from "@/lib/it-assets"
import { cn } from "@/lib/utils"
import type { ExitPerson } from "@/server/exit-interviews"
import { ExitForm } from "./exit-form"
import { ImportButton } from "./import-button"

type Props = { orgSlug: string; filters: ExitFilters; options: Showing[]; lists: PeopleLists; mayExport: boolean; isHr: boolean; canImport: boolean; choices: ExitPerson[] }

const TEMPLATE =
  "Employee ID,Separation Date,Reason For Leaving,Would you work for this organisation again,What did you like most about the organisation,Anything else you would like to share with us\n" +
  "2004,15-Jan-2027,Better opportunity,Yes,The team,More learning budget\n"

export function ExitControls({ orgSlug, filters, options, lists, mayExport, isHr, canImport, choices }: Props) {
  const [adding, setAdding] = useState(false)
  return (
    <DeskBar
      orgSlug={orgSlug}
      showing={filters.showing}
      options={options}
      q={filters.q}
      search="Search employee"
      filtersInUse={exitFiltersInUse(filters)}
      exportPath={mayExport ? "/api/export/exit-interviews" : null}
      panel={(apply, close) => <ExitFilter filters={filters} lists={lists} onApply={apply} onClose={close} />}
    >
      {canImport && (
        <ImportButton
          orgSlug={orgSlug}
          list="exits"
          title="Import exit interviews"
          template={TEMPLATE}
          about={<>Columns: <b>Employee ID</b> (or email), <b>Separation Date</b>, <b>Reason For Leaving</b> ({Object.values(REASONS).join(", ")}; any other words are kept as Other), and the answers. Imported interviews are history: no clearance is started for them.</>}
        />
      )}
      {choices.length > 0 && (
        <>
          <button type="button" onClick={() => setAdding(true)} className={`${mainBtn} inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap sm:flex-none`}><Plus className="h-4 w-4" aria-hidden /> {isHr ? "Add exit interview" : "Fill in my exit interview"}</button>
          {adding && <ExitForm orgSlug={orgSlug} choices={choices} isHr={isHr} editing={null} onClose={() => setAdding(false)} />}
        </>
      )}
    </DeskBar>
  )
}

function ExitFilter({ filters, lists, onClose, onApply }: { filters: ExitFilters; lists: PeopleLists; onClose: () => void; onApply: (f: Record<string, string>) => void }) {
  const [f, setF] = useState(filters)
  const [manager, setManager] = useState<Picked>(lists.manager)
  const put = (c: Partial<ExitFilters>) => setF((old) => ({ ...old, ...c }))

  function apply() {
    if (wrongDates(f.sepFrom, f.sepTo) || wrongDates(f.addedFrom, f.addedTo) || wrongDates(f.changedFrom, f.changedTo)) return
    const all = { ...f, manager: manager?.id ?? "" }
    onApply(Object.fromEntries(EXIT_PANEL.map((k) => {
      const v = all[k]
      return [k, Array.isArray(v) ? v.join(",") : String(v ?? "").trim()]
    })))
  }

  return (
    <FilterForm title="Filter exit interviews" onClose={onClose} onApply={apply} onClear={() => onApply(Object.fromEntries(EXIT_PANEL.map((k) => [k, ""])))}>
      <p className="-mt-3 text-[13px] text-muted">Every column in this list can be filtered</p>
      <PeopleFields f={f} put={put} lists={lists} manager={manager} onManager={setManager} />
      <h3 className={filterHeading}>Columns</h3>
      <Days label="Separation date" from={f.sepFrom} to={f.sepTo} onFrom={(sepFrom) => put({ sepFrom })} onTo={(sepTo) => put({ sepTo })} />
      <Chips label="Reason for leaving" options={Object.entries(REASONS)} value={f.reason} onChange={(v) => put({ reason: v as ExitFilters["reason"] })} />
      <div role="group" aria-label="Would work here again">
        <p className="text-[13px] font-semibold text-ink">Would work here again</p>
        <div className="mt-1.5 inline-flex overflow-hidden rounded-lg border border-gray-300">
          {([["", "Any"], ...Object.entries(REJOIN)] as [Rejoin | "", string][]).map(([k, text]) => (
            <button key={k || "any"} type="button" aria-pressed={f.rejoin === k} onClick={() => put({ rejoin: k })} className={cn("px-3 py-2 text-[13px] font-semibold", f.rejoin === k ? "bg-ink text-white" : "bg-white text-ink hover:bg-page")}>{text}</button>
          ))}
        </div>
      </div>
      <Words label={'"Liked most" contains'} placeholder="Words in the answer" value={f.liked} onChange={(liked) => put({ liked })} />
      <Words label={'"Anything to share" contains'} placeholder="Words in the answer" value={f.shared} onChange={(shared) => put({ shared })} />
      <Chips label="Clearance status" options={Object.entries(CLEARANCE_STATE)} value={f.clearance} onChange={(v) => put({ clearance: v as ExitFilters["clearance"] })} />
      <Words label="Added by" placeholder="Name or employee ID" value={f.by} onChange={(by) => put({ by })} />
      <Days label="Added time" from={f.addedFrom} to={f.addedTo} onFrom={(addedFrom) => put({ addedFrom })} onTo={(addedTo) => put({ addedTo })} />
      <Words label="Modified by" placeholder="Name or employee ID" value={f.changedBy} onChange={(changedBy) => put({ changedBy })} />
      <Days label="Modified time" from={f.changedFrom} to={f.changedTo} onFrom={(changedFrom) => put({ changedFrom })} onTo={(changedTo) => put({ changedTo })} />
    </FilterForm>
  )
}
