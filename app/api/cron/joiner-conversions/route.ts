import { timingSafeEqual } from "crypto"
import { NextResponse } from "next/server"
import { runDueConversions } from "@/server/joiners"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Converts candidates whose scheduled conversion date has arrived, across every workspace. Runs once a
 * day; safe to call more often, since each candidate is converted once and then its schedule is cleared.
 *
 * Scheduling it:
 *  - On Vercel: vercel.json already lists this path (daily at 01:00 UTC). Vercel cron requests include
 *    the "Authorization: Bearer <CRON_SECRET>" header automatically once CRON_SECRET is set in the project.
 *  - Self-hosted (Docker etc.): add a system cron that calls it with the same header, e.g.
 *      0 1 * * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<your-host>/api/cron/joiner-conversions
 *
 * CRON_SECRET must be at least 16 characters, or the endpoint refuses every request.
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
