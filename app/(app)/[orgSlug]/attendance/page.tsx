import { notFound } from "next/navigation"
import { Fingerprint } from "lucide-react"
import { requireActor } from "@/lib/access"
import { AttendanceToday } from "@/components/attendance/attendance-today"
import { AttendanceViews } from "@/components/attendance/attendance-views"
import { VIEWS } from "@/lib/attendance"
import { myAttendance } from "@/server/attendance"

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
  const data = await myAttendance(actor, sp)
  if (!data) return <p className="py-20 text-center text-gray-500">No employee record found for your account.</p>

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
      <AttendanceToday orgSlug={orgSlug} today={data.today} shift={data.shift} />
      <AttendanceViews view={VIEWS.find((v) => v === sp.view) ?? "timeline"} period={data.period} days={data.days} shift={data.shift} todayIso={data.todayIso} />
    </div>
  )
}
