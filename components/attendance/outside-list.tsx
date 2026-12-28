"use client"

import { useDisplay } from "@/components/display-provider"
import type { OutsideCheckIn } from "@/server/attendance"
import { SpotLabel } from "./spot"

/**
 * For HR and managers: office check-ins in the open period that were outside the office area or came
 * with a reason, so the "Allow with a reason" rule can be followed up.
 */
export function OutsideCheckIns({ rows }: { rows: OutsideCheckIn[] }) {
  const show = useDisplay()
  return (
    <section aria-labelledby="outside-title" className="rounded-2xl border border-line bg-white">
      <div className="border-b border-line px-4 py-3">
        <h2 id="outside-title" className="text-sm font-semibold text-ink">Checked in outside the office</h2>
        <p className="text-xs text-muted">People you look after who checked in at the office from outside its area, or without a location, in this period.</p>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted">Nobody checked in outside the office in this period.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Date</th>
                <th scope="col" className="px-4 py-2 font-medium">Person</th>
                <th scope="col" className="px-4 py-2 font-medium">Check-in</th>
                <th scope="col" className="px-4 py-2 font-medium">Where</th>
                <th scope="col" className="px-4 py-2 font-medium">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink">{show.day(r.date, { weekday: "short", day: "numeric", month: "short" })}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-medium text-ink">{r.name}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink">{r.checkIn ? show.time(r.checkIn) : "—"}</td>
                  <td className="max-w-[14rem] px-4 py-2.5"><SpotLabel spot={r.spot} /></td>
                  <td className="max-w-[20rem] px-4 py-2.5 text-ink">{r.spot.reason ?? <span className="text-muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
