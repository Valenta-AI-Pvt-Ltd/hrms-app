"use client"

import { useState } from "react"
import type { Picked } from "@/components/it-assets/person-picker"
import { CATEGORIES, filtersInUse, NOT_SET, PANEL, PRIORITIES, RATINGS, STATUS, STATUSES, type RequestFilters } from "@/lib/hr-desk"
import type { Showing } from "@/lib/it-assets"
import { DeskBar } from "./desk-bar"
import { Chips, Choice, Days, filterHeading, FilterForm, PeopleFields, same, Three, Words, wrongDates, type PeopleLists } from "./filter-fields"

type Lists = PeopleLists & { answeredBy: { id: string; name: string }[] }
type Props = { orgSlug: string; filters: RequestFilters; options: Showing[]; lists: Lists; mayExport: boolean; children?: React.ReactNode }

export function RequestControls({ orgSlug, filters, options, lists, mayExport, children }: Props) {
  return (
    <DeskBar
      orgSlug={orgSlug}
      showing={filters.showing}
      options={options}
      q={filters.q}
      search="Search request, name or ID"
      filtersInUse={filtersInUse(filters)}
      exportPath={mayExport ? "/api/export/hr-requests" : null}
      panel={(apply, close) => <RequestFilter filters={filters} lists={lists} onApply={apply} onClose={close} />}
    >
      {children}
    </DeskBar>
  )
}

function RequestFilter({ filters, lists, onClose, onApply }: { filters: RequestFilters; lists: Lists; onClose: () => void; onApply: (f: Record<string, string>) => void }) {
  const [f, setF] = useState(filters)
  const [manager, setManager] = useState<Picked>(lists.manager)
  const put = (c: Partial<RequestFilters>) => setF((old) => ({ ...old, ...c }))

  function apply() {
    if (wrongDates(f.raisedFrom, f.raisedTo) || wrongDates(f.addedFrom, f.addedTo)) return
    const all = { ...f, manager: manager?.id ?? "" }
    onApply(
      Object.fromEntries(
        PANEL.map((k) => {
          const v = all[k]
          return [k, Array.isArray(v) ? v.join(",") : v === "any" ? "" : v.trim()]
        })
      )
    )
  }

  return (
    <FilterForm title="Filter support requests" onClose={onClose} onApply={apply} onClear={() => onApply(Object.fromEntries(PANEL.map((k) => [k, ""])))}>
      <PeopleFields f={f} put={put} lists={lists} manager={manager} onManager={setManager} />
      <h3 className={filterHeading}>Columns</h3>
      <Words label="Employee ID" placeholder="For example 1978" value={f.code} onChange={(code) => put({ code })} />
      <Days label="Raised on" from={f.raisedFrom} to={f.raisedTo} onFrom={(raisedFrom) => put({ raisedFrom })} onTo={(raisedTo) => put({ raisedTo })} />
      <Days label="Added time" from={f.addedFrom} to={f.addedTo} onFrom={(addedFrom) => put({ addedFrom })} onTo={(addedTo) => put({ addedTo })} />
      <Words label="Description contains" placeholder="Words in the request" value={f.description} onChange={(description) => put({ description })} />
      <Chips label="HR category" options={same(CATEGORIES)} value={f.category} onChange={(category) => put({ category })} />
      <Chips label="Priority" options={same([...PRIORITIES, NOT_SET])} value={f.priority} onChange={(priority) => put({ priority })} />
      <Three label="Attachment" yes="With file" no="No file" value={f.file} onChange={(file) => put({ file })} />
      <Chips label="Support request status" options={STATUSES.map((s) => [s, STATUS[s]] as const)} value={f.status} onChange={(v) => put({ status: STATUSES.filter((s) => v.includes(s)) })} />
      <Choice label="HR response by" every="Anyone" options={lists.answeredBy.map((u) => [u.id, u.name] as const)} value={f.by} onChange={(by) => put({ by })} />
      <Words label="Resolution or comments contain" placeholder="Words in the HR response" value={f.resolution} onChange={(resolution) => put({ resolution })} />
      <Chips label="Experience rating" options={Object.entries(RATINGS)} value={f.rating} onChange={(rating) => put({ rating })} />
      <Three label="Proposed solution" yes="Given" no="Not given" value={f.solution} onChange={(solution) => put({ solution })} />
    </FilterForm>
  )
}
