import { notFound } from "next/navigation"
import { requireActor } from "@/lib/access"
import { AttendanceToday } from "@/components/attendance/attendance-today"
import { AttendanceViews } from "@/components/attendance/attendance-views"
import { VIEWS } from "@/lib/attendance"
import { myAttendance } from "@/server/attendance"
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

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-muted">Time · {data.name}</p>
        <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Attendance</h1>
      </div>
      <AttendanceToday orgSlug={orgSlug} today={data.today} shift={data.shift} geofence={geofence} />
      <AttendanceViews view={VIEWS.find((v) => v === sp.view) ?? "timeline"} period={data.period} days={data.days} shift={data.shift} todayIso={data.todayIso} />
    </div>
  )
}
