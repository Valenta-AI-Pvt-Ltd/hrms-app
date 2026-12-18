import { timingSafeEqual } from "crypto"
import { NextResponse } from "next/server"
import { runAllAttendanceAlerts } from "@/server/attendance-alerts"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Tells reporting managers about missed check-ins and check-outs in every workspace. Call it every
 * 15 minutes from a scheduler with the header "Authorization: Bearer <CRON_SECRET>". Safe to call
 * more often: each person, day and kind is told once.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  const sent = Buffer.from(req.headers.get("authorization") ?? "")
  const want = Buffer.from(`Bearer ${secret ?? ""}`)
  if (!secret || secret.length < 16 || sent.length !== want.length || !timingSafeEqual(sent, want)) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 })
  }
  try {
    return NextResponse.json(await runAllAttendanceAlerts())
  } catch (e) {
    console.error("[cron] attendance alerts", e)
    return NextResponse.json({ error: "Failed" }, { status: 500 })
  }
}
