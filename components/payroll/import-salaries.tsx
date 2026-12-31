"use client"

import { useDisplay } from "@/components/display-provider"
import { rupees } from "@/lib/payroll/format"
import { importSalaries } from "@/server/actions/payroll/salaries"
import type { ImportLine } from "@/server/payroll/salaries"
import { ImportPanel } from "./import-panel"

const TEMPLATE = "Employee code,CTC year,Effective from,Reason,Structure\r\nE001,1800000,2027-04-01,Yearly revision,Standard\r\n"

export function ImportSalaries({ orgSlug, onClose }: { orgSlug: string; onClose: () => void }) {
  const show = useDisplay()
  return (
    <ImportPanel<ImportLine>
      title="Import salaries" template={{ name: "salaries-template.csv", text: TEMPLATE }} fields={["employeecode", "ctcyear", "effectivefrom", "reason"]} onClose={onClose}
      about="One line for each person: employee code, yearly CTC, date as 2027-04-01, reason, and the structure. Leave the structure empty to keep the present one. Every salary still needs approval."
      send={(rows, dryRun) => importSalaries(orgSlug, { rows, dryRun })} saveLabel={(n) => `Send ${n} for approval`}
      table={(lines) => (
        <table className="w-full min-w-[560px] text-left">
          <thead className="sticky top-0 bg-page text-[13px] text-muted"><tr><th className="px-3 py-2">Person</th><th className="px-3 py-2 text-right">Before</th><th className="px-3 py-2 text-right">New CTC</th><th className="px-3 py-2 text-right">Change</th><th className="px-3 py-2">From</th></tr></thead>
          <tbody className="divide-y divide-line">{lines.map((l) => <tr key={l.row}><td className="px-3 py-2">{l.name}</td><td className="px-3 py-2 text-right tabular-nums text-muted">{l.before ? rupees(l.before) : "None"}</td><td className="px-3 py-2 text-right font-semibold tabular-nums">{rupees(l.after)}</td><td className="px-3 py-2 text-right tabular-nums">{l.change ?? ""}</td><td className="px-3 py-2">{show.day(l.from)}</td></tr>)}</tbody>
        </table>
      )}
    />
  )
}
