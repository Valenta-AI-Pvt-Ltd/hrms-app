import { timingSafeEqual } from "crypto"
import { NextResponse } from "next/server"
import { runDueConversions } from "@/server/joiners"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Converts candidates whose scheduled conversion date has arrived, across every workspace. Call it once
 * a day from a scheduler with the header "Authorization: Bearer <CRON_SECRET>". Safe to call more often:
 * each candidate is converted once, then its schedule is cleared.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  const sent = Buffer.from(req.headers.get("authorization") ?? "")
  const want = Buffer.from(`Bearer ${secret ?? ""}`)
  if (!secret || secret.length < 16 || sent.length !== want.length || !timingSafeEqual(sent, want)) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 })
  }
  try {
    return NextResponse.json(await runDueConversions())
  } catch (e) {
    console.error("[cron] joiner conversions", e)
    return NextResponse.json({ error: "Failed" }, { status: 500 })
  }
}
