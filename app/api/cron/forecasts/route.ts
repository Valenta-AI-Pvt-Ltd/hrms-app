import { timingSafeEqual } from "crypto"
import { NextResponse } from "next/server"
import { runDue } from "@/server/forecasting/make"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 300

/**
 * Makes the forecasts of every company once a week, and those that somebody asked for and that still wait. Call it
 * once a day with the header "Authorization: Bearer <CRON_SECRET>". Safe to call again.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  const sent = Buffer.from(req.headers.get("authorization") ?? "")
  const want = Buffer.from(`Bearer ${secret ?? ""}`)
  if (!secret || secret.length < 16 || sent.length !== want.length || !timingSafeEqual(sent, want)) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 })
  }
  try {
    return NextResponse.json(await runDue())
  } catch (e) {
    console.error("[cron] forecasts", e)
    return NextResponse.json({ error: "Failed" }, { status: 500 })
  }
}
