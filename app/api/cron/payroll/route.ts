import { timingSafeEqual } from "crypto"
import { NextResponse } from "next/server"
import { workForAll } from "@/server/payroll/jobs"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

/**
 * Continues payroll calculations that a stopped server left behind. Call it every few minutes from a
 * scheduler with the header "Authorization: Bearer <CRON_SECRET>". Safe to call at any time: a part
 * is never done twice. Without a scheduler, an open run page does the same.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  const sent = Buffer.from(req.headers.get("authorization") ?? "")
  const want = Buffer.from(`Bearer ${secret ?? ""}`)
  if (!secret || secret.length < 16 || sent.length !== want.length || !timingSafeEqual(sent, want)) return NextResponse.json({ error: "Not allowed" }, { status: 401 })
  try {
    return NextResponse.json(await workForAll())
  } catch (e) {
    console.error("[cron] payroll", e instanceof Error ? e.name : "error")
    return NextResponse.json({ error: "Failed" }, { status: 500 })
  }
}
