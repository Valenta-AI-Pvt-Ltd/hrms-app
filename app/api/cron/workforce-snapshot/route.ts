import { timingSafeEqual } from "crypto"
import { NextResponse } from "next/server"
import { runSnapshots } from "@/server/analytics/snapshot"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Keeps yesterday's counts of people for Analytics, for every company. Call it once a day with the header
 * "Authorization: Bearer <CRON_SECRET>", best after midnight of the last time zone. Days missed in the last week
 * are made up. Safe to call again.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  const sent = Buffer.from(req.headers.get("authorization") ?? "")
  const want = Buffer.from(`Bearer ${secret ?? ""}`)
  if (!secret || secret.length < 16 || sent.length !== want.length || !timingSafeEqual(sent, want)) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 })
  }
  try {
    return NextResponse.json(await runSnapshots())
  } catch (e) {
    console.error("[cron] workforce snapshot", e)
    return NextResponse.json({ error: "Failed" }, { status: 500 })
  }
}
