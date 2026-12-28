import { notFound } from "next/navigation"
import { Fingerprint } from "lucide-react"
import { requireActor } from "@/lib/access"
import { AttendanceToday } from "@/components/attendance/attendance-today"
import { AttendanceViews } from "@/components/attendance/attendance-views"
import { VIEWS } from "@/lib/attendance"
import { myAttendance, outsideCheckIns } from "@/server/attendance"
import { OutsideCheckIns } from "@/components/attendance/outside-list"
import { getOrgSettings } from "@/lib/settings"

export const metadata = { title: "Attendance" }

export default async function AttendancePage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ view?: string; from?: string; to?: string }> }) {
  const { orgSlug } = await params
  const sp = await searchParams

  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  const [data, { geofence }] = await Promise.all([myAttendance(actor, sp), getOrgSettings(actor.orgId)])
  if (!data) return <p className="py-20 text-center text-gray-500">No employee record found for your account.</p>
  // HR and managers: who checked in outside the office in this period (hidden while the rule is off and nothing was flagged)
  const outside = await outsideCheckIns(actor, data.period)

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden>
          <Fingerprint className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm text-muted">Time · {data.name}</p>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Attendance</h1>
        </div>
      </div>
      <AttendanceToday orgSlug={orgSlug} today={data.today} shift={data.shift} geofence={geofence} />
      <AttendanceViews view={VIEWS.find((v) => v === sp.view) ?? "timeline"} period={data.period} days={data.days} shift={data.shift} todayIso={data.todayIso} />
      {outside && (geofence !== "off" || outside.length > 0) && <OutsideCheckIns rows={outside} />}
    </div>
  )
}
